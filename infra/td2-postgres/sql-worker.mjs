import { requireSafe, sqlIdentity, sqlPostInitIdentity, sqlSessions, targetUrl, workerFailure } from './guard.mjs';

// Direct execution cannot connect. The parent supplies an IPC payload only after
// validating the explicit URL and the pinned local Docker/container identity.
if (typeof process.send !== 'function') process.exitCode = 1;
else process.once('message', async payload => {
  const clients = [];
  let importing = false;
  try {
    const target = targetUrl(payload?.raw, payload?.database, payload?.password);
    requireSafe(['empty', 'postinit'].includes(payload.mode ?? 'empty'), 'SQL_POSTINIT_REJECTED');
    requireSafe(/^[a-f0-9-]{36}$/.test(payload.marker), 'MARKER_REJECTED');
    importing = true;
    const { default: pg } = await import('pg');
    importing = false;
    const sessions = [];
    for (let index = 0; index < 3; index++) {
      const connection = new pg.Client({ ...target, ssl: false, options: '',
        application_name: 'tripdex-td2-qualification', connectionTimeoutMillis: 3_000, query_timeout: 5_000 });
      clients.push(connection);
      await connection.connect();
      await connection.query('BEGIN READ ONLY');
      const { rows: [session] } = await connection.query(`SELECT pg_backend_pid() AS pid,
        current_database() AS database, current_user AS username, session_user AS "sessionUser"`);
      const { rows: [defaults] } = await connection.query('SHOW default_transaction_isolation');
      const { rows: [current] } = await connection.query('SHOW transaction_isolation');
      const { rows: [readOnly] } = await connection.query('SHOW transaction_read_only');
      sessions.push({ ...session, defaultIsolation: defaults.default_transaction_isolation,
        transactionIsolation: current.transaction_isolation, readOnly: readOnly.transaction_read_only });
    }
    const [client, , observer] = clients;
    const { rows: observations } = await observer.query(`SELECT activity.pid, activity.datname AS database,
      activity.usename AS username, pg_blocking_pids(activity.pid) AS blockers
      FROM pg_stat_activity activity WHERE activity.pid=ANY($1::int[])`, [sessions.map(session => session.pid)]);
    sqlSessions(sessions, observations, target.database);
    const { rows: [row] } = await client.query(`
      SELECT current_database() AS database, current_user AS username, session_user AS "sessionUser",
        current_setting('server_version_num')::int AS version, pg_is_in_recovery() AS recovery,
        (SELECT min(marker) FROM td2_guard.cluster_identity) AS marker,
        (SELECT count(*)::int FROM td2_guard.cluster_identity) AS "markerCount",
        (SELECT min(purpose) FROM td2_guard.cluster_identity) AS purpose,
        (SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()) AS owner,
        (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f')) AS "appRelations",
        (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f') AND pg_get_userbyid(c.relowner)<>'td2_owner') AS "wrongOwners",
        (SELECT count(*)::int FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member
          WHERE r.rolname IN ('td2_runtime','td2_owner','anon','authenticated')) AS memberships,
        has_schema_privilege(current_user,'public','CREATE') AS "runtimeCreate",
        has_schema_privilege(current_user,'td2_guard','CREATE') AS "guardCreate",
        has_database_privilege('anon',current_database(),'CONNECT') AS "anonConnect",
        has_database_privilege('authenticated',current_database(),'CONNECT') AS "authenticatedConnect",
        (SELECT json_agg(json_build_object('rolname',rolname,'rolsuper',rolsuper,'rolcanlogin',rolcanlogin,
          'rolbypassrls',rolbypassrls,'rolcreatedb',rolcreatedb,'rolcreaterole',rolcreaterole,
          'rolreplication',rolreplication,'rolinherit',rolinherit)) FROM pg_roles
          WHERE rolname IN ('td2_admin','td2_owner','td2_runtime','anon','authenticated')) AS roles
    `);
    if (payload.mode === 'postinit') sqlPostInitIdentity(row, target.database, payload.marker);
    else sqlIdentity(row, target.database, payload.marker);
    for (const connection of clients) await connection.query('ROLLBACK');
    await Promise.all(clients.map(connection => connection.end()));
    process.send({ ok: true, database: target.database, version: row.version,
      sessions: sessions.length, defaultIsolation: sessions[0].defaultIsolation,
      transactionIsolation: sessions[0].transactionIsolation }, () => process.disconnect());
  } catch (error) {
    await Promise.allSettled(clients.map(connection => connection.end()));
    process.exitCode = 1;
    process.send({ ok: false, code: workerFailure(error, importing) }, () => process.disconnect());
  }
});
