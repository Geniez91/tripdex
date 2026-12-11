import assert from 'node:assert/strict';
import { test } from 'node:test';
import { childEnvironment, config, containerIdentity, isolatedNetwork, localContext,
  GuardError, parseCommand, pinnedImage, safeWorkerCode, sqlIdentity, sqlPostInitIdentity, sqlSessions, targetUrl, workerFailure } from './guard.mjs';

const password = '1'.repeat(64);
const id = 'a'.repeat(64);
const state = { marker: '11111111-2222-4333-8444-555555555555', imageId: 'sha256:' + 'b'.repeat(64),
  digest: 'postgres@sha256:' + 'c'.repeat(64) };
const url = `postgresql://td2_runtime:${password}@127.0.0.1:55432/tripdex_fresh`;

test('worker diagnostics expose only approved guard codes, SQLSTATE values and generic import failure', () => {
  assert.equal(workerFailure(new GuardError('SQL_CLUSTER_MARKER_REJECTED')), 'SQL_CLUSTER_MARKER_REJECTED');
  assert.equal(workerFailure(Object.assign(new Error('secret URL and password'), { code: '28P01' })), 'SQLSTATE_28P01');
  assert.equal(workerFailure(new Error('secret module path'), true), 'SQL_IMPORT_FAILED');
  for (const error of [new GuardError(url), new Error(url), { message: url, code: url }, { code: 'P2002' },
    { code: 'ECONNREFUSED', address: 'secret host' }, { code: '99999', detail: 'secret detail' }])
    assert.equal(workerFailure(error), 'SQL_QUALIFICATION_REJECTED');
  for (const code of ['SQLSTATE_28P01', 'SQL_IMPORT_FAILED', 'SQL_SESSION_STATE_REJECTED'])
    assert.equal(safeWorkerCode(code), code);
  for (const code of [undefined, url, 'SQLSTATE_99999', 'SQLSTATE_28P01\npassword', { code: 'SQLSTATE_28P01' }])
    assert.equal(safeWorkerCode(code), 'SQL_QUALIFICATION_REJECTED');
});

test('only qualification commands and exact argument counts are accepted', () => {
  for (const command of [['prepare'], ['pin-image'], ['pin-container', id, 'fresh.url', 'upgrade.url'], ['qualify', 'tripdex_fresh', 'fresh.url']])
    assert.doesNotThrow(() => parseCommand(command));
  for (const command of [[], ['exec', 'node', 'dist/main.js'], ['test:db'], ['migrate'], ['seed'], ['qualify'],
    ['qualify', 'tripdex_fresh'], ['qualify', 'postgres', 'fresh.url'], ['qualify', 'tripdex_fresh', 'fresh.url', '--force'],
    ['pin-container', 'short-id', 'fresh.url', 'upgrade.url']])
    assert.throws(() => parseCommand(command));
});

test('the explicit runtime URL accepts only its exact loopback target and local secret', () => {
  assert.deepEqual(targetUrl(url, 'tripdex_fresh', password), {
    host: '127.0.0.1', port: 55432, database: 'tripdex_fresh', user: 'td2_runtime', password,
  });
  for (const rejected of [undefined, '', 'not-a-url', url.replace('postgresql:', 'postgres:'),
    url.replace('127.0.0.1', 'db.example.invalid'), url.replace('127.0.0.1', 'localhost'),
    url.replace('127.0.0.1', '[::1]'), url.replace('127.0.0.1', '127.1'), url.replace('55432', '5432'),
    url.replace('tripdex_fresh', 'tripdex_upgrade'), url.replace('tripdex_fresh', 'postgres'),
    url.replace('td2_runtime', 'td2_admin'), url.replace(password, '2'.repeat(64)), url + '/',
    url + '?host=db.example.invalid', url + '?port=5432', url + '?password=override', url + '?user=td2_admin',
    url + '?sslmode=require', url + '?options=-c%20role=td2_admin', url + '#host=remote'])
    assert.throws(() => targetUrl(rejected, 'tripdex_fresh', password));
  assert.throws(() => targetUrl(url, 'postgres', password));
  assert.throws(() => targetUrl(url, 'tripdex_fresh', ''));
});

test('child environments exclude database, Supabase, Docker overrides, Node loaders and test opt-ins', () => {
  const clean = childEnvironment({ SystemRoot: 'C:/Windows', PATH: 'C:/Windows/System32',
    DATABASE_URL: 'remote', PGHOST: 'remote', PGPORT: '5432', PGPASSWORD: 'external', PGOPTIONS: 'override',
    SUPABASE_URL: 'remote', SUPABASE_SERVICE_ROLE_KEY: 'external', NODE_OPTIONS: '--import external',
    DOCKER_HOST: 'tcp://remote:2375', DOCKER_CONTEXT: 'remote', DOCKER_CONFIG: 'external',
    RUN_PHOTO_CONTEST_CONCURRENCY: 'true', TRIPDEX_TEST_DATABASE_ISOLATED: 'true' });
  assert.deepEqual(clean, { SystemRoot: 'C:/Windows', PATH: 'C:/Windows/System32' });
});

test('Docker context must resolve to the fixed local Windows pipe', () => {
  assert.doesNotThrow(() => localContext({ Name: config.context, Endpoints: { docker: { Host: config.endpoint } } }));
  for (const value of [undefined, { Name: 'remote' },
    { Name: config.context, Endpoints: { docker: { Host: 'tcp://remote:2375' } } },
    { Name: config.context, Endpoints: { docker: { Host: 'npipe:////./pipe/other' } } }])
    assert.throws(() => localContext(value));
});

test('image pinning requires the official versioned tag, immutable ID and repository digest', () => {
  const image = { Id: state.imageId, Os: 'linux', RepoTags: [config.image], RepoDigests: [state.digest] };
  assert.deepEqual(pinnedImage(image), { imageId: state.imageId, digest: state.digest });
  for (const patch of [{ Id: 'tag' }, { Os: 'windows' }, { RepoTags: ['postgres:latest'] },
    { RepoDigests: [] }, { RepoDigests: ['other/postgres@sha256:' + 'c'.repeat(64)] }])
    assert.throws(() => pinnedImage({ ...image, ...patch }));
});

function container() {
  return {
    Id: id, Name: '/tripdex-td2-pg', Image: state.imageId,
    Config: { Image: state.digest, Labels: { 'com.docker.compose.project': config.project,
      'com.docker.compose.service': 'postgres', 'com.tripdex.purpose': config.purpose, 'com.tripdex.cluster-marker': state.marker } },
    State: { Running: true, Health: { Status: 'healthy' } },
    HostConfig: { Privileged: false, RestartPolicy: { Name: 'no' }, NanoCpus: 2_000_000_000,
      Memory: 2_147_483_648, MemorySwap: 2_147_483_648, PidsLimit: 128, SecurityOpt: ['no-new-privileges:true'] },
    NetworkSettings: { Ports: { '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '55432' }] },
      Networks: { 'tripdex-td2-pg-isolated': {} } },
    Mounts: [{ Destination: '/var/lib/postgresql/data', Name: 'tripdex-td2-pg-data', Type: 'volume', RW: true },
      ...['/docker-entrypoint-initdb.d/10-td2.sql', '/run/secrets/admin-password', '/run/secrets/runtime-password', '/run/secrets/cluster-marker']
        .map(Destination => ({ Destination, Source: 'local-file', Type: 'bind', RW: false }))],
  };
}

test('container qualification rejects identity, publication, resource and mount deviations', () => {
  assert.doesNotThrow(() => containerIdentity(container(), state, id));
  const mutations = [c => { c.Id = 'd'.repeat(64); }, c => { c.Name = '/other'; },
    c => { c.Config.Labels['com.tripdex.cluster-marker'] = 'other'; }, c => { c.Config.Labels['com.docker.compose.project'] = 'other'; },
    c => { c.Config.Image = config.image; }, c => { c.Image = 'sha256:' + 'd'.repeat(64); },
    c => { c.State.Health.Status = 'unhealthy'; }, c => { c.HostConfig.Privileged = true; },
    c => { c.HostConfig.RestartPolicy.Name = 'always'; }, c => { c.HostConfig.NanoCpus = 0; },
    c => { c.HostConfig.Memory = 0; }, c => { c.HostConfig.MemorySwap = -1; }, c => { c.HostConfig.PidsLimit = 0; },
    c => { c.HostConfig.PidMode = 'host'; }, c => { c.HostConfig.IpcMode = 'host'; },
    c => { c.HostConfig.CapAdd = ['SYS_ADMIN']; }, c => { c.HostConfig.SecurityOpt = []; },
    c => { c.NetworkSettings.Ports['5432/tcp'][0].HostIp = '0.0.0.0'; },
    c => { c.NetworkSettings.Ports['5432/tcp'].push({ HostIp: '::', HostPort: '55432' }); },
    c => {
      c.HostConfig.PortBindings = { '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '55432' }] };
      c.NetworkSettings.Ports['5432/tcp'] = [];
    },
    c => { c.NetworkSettings.Networks.other = {}; }, c => { c.Mounts[0].Name = 'unrelated-volume'; },
    c => { c.Mounts[1].RW = true; }, c => { c.Mounts[1].Source = '/var/run/docker.sock'; },
    c => { c.Mounts.push({ Destination: '/socket', Source: '/var/run/docker.sock', Type: 'bind', RW: true }); }];
  for (const mutate of mutations) {
    const changed = container();
    mutate(changed);
    assert.throws(() => containerIdentity(changed, state, id));
  }
});

test('the dedicated publishing bridge contains only the expected container', () => {
  const network = { Name: 'tripdex-td2-pg-isolated', Internal: false, Driver: 'bridge', Containers: { [id]: {} },
    Labels: { 'com.docker.compose.project': config.project, 'com.tripdex.purpose': config.purpose } };
  assert.doesNotThrow(() => isolatedNetwork(network, id));
  for (const patch of [{ Internal: true }, { Driver: 'host' }, { Name: 'bridge' }, { Labels: {} },
    { Containers: {} }, { Containers: { [id]: {}, other: {} } }])
    assert.throws(() => isolatedNetwork({ ...network, ...patch }, id));
});

function sqlRow() {
  return { database: 'tripdex_fresh', username: config.user, sessionUser: config.user, marker: state.marker,
    markerCount: 1, purpose: config.purpose, version: 170010, recovery: false, owner: 'td2_owner', appRelations: 0, memberships: 0,
    runtimeCreate: false, guardCreate: false, anonConnect: false, authenticatedConnect: false,
    roles: ['td2_admin', 'td2_owner', config.user, 'anon', 'authenticated'].map(rolname => ({ rolname,
      rolsuper: rolname === 'td2_admin', rolcanlogin: ['td2_admin', config.user].includes(rolname),
      rolbypassrls: false, rolcreatedb: false, rolcreaterole: false, rolreplication: false, rolinherit: false })) };
}

test('SQL qualification requires cluster marker, exact role, PostgreSQL 17 and empty application schema', () => {
  assert.doesNotThrow(() => sqlIdentity(sqlRow(), 'tripdex_fresh', state.marker));
  for (const patch of [{ database: 'tripdex_upgrade' }, { username: 'td2_admin' }, { sessionUser: 'td2_admin' },
    { marker: 'other' }, { markerCount: 2 }, { purpose: 'other' }, { version: 160010 }, { version: 180000 },
    { recovery: true }, { owner: config.user }, { appRelations: 1 }, { memberships: 1 }, { roles: [] }])
    assert.throws(() => sqlIdentity({ ...sqlRow(), ...patch }, 'tripdex_fresh', state.marker));
  for (const name of ['td2_owner', config.user, 'anon', 'authenticated']) {
    for (const flag of ['rolsuper', 'rolbypassrls', 'rolcreatedb', 'rolcreaterole', 'rolreplication', 'rolinherit']) {
      const row = sqlRow();
      row.roles.find(role => role.rolname === name)[flag] = true;
      assert.throws(() => sqlIdentity(row, 'tripdex_fresh', state.marker));
    }
    const row = sqlRow();
    row.roles.find(role => role.rolname === name).rolcanlogin = name !== config.user;
    assert.throws(() => sqlIdentity(row, 'tripdex_fresh', state.marker));
  }
});

test('SQL qualification denies runtime CREATE and client CONNECT privileges', () => {
  assert.doesNotThrow(() => sqlIdentity(sqlRow(), 'tripdex_fresh', state.marker));
  for (const flag of ['runtimeCreate', 'guardCreate', 'anonConnect', 'authenticatedConnect']) {
    const row = sqlRow();
    row[flag] = true;
    assert.throws(() => sqlIdentity(row, 'tripdex_fresh', state.marker));
  }
});

test('postinit qualification is separate and never allows populated schemas through the empty guard', () => {
  const populated = { ...sqlRow(), appRelations: 20, wrongOwners: 0 };
  assert.throws(() => sqlIdentity(populated, 'tripdex_fresh', state.marker));
  assert.doesNotThrow(() => sqlPostInitIdentity(populated, 'tripdex_fresh', state.marker));
  for (const patch of [{ appRelations: 0 }, { wrongOwners: 1 }, { username: 'td2_admin' }, { runtimeCreate: true },
    { marker: 'different' }, { owner: 'td2_runtime' }, { memberships: 1 }])
    assert.throws(() => sqlPostInitIdentity({ ...populated, ...patch }, 'tripdex_fresh', state.marker));
});

test('SQL sessions require two independent connections and their separate observer with known isolation', () => {
  const sessions = [101, 102, 103].map(pid => ({ pid, database: 'tripdex_fresh', username: config.user,
    sessionUser: config.user, defaultIsolation: 'read committed', transactionIsolation: 'read committed', readOnly: 'on' }));
  const observations = sessions.map(session => ({ pid: session.pid, database: session.database, username: session.username, blockers: [] }));
  assert.doesNotThrow(() => sqlSessions(sessions, observations, 'tripdex_fresh'));
  assert.throws(() => sqlSessions(sessions.slice(0, 2), observations, 'tripdex_fresh'));
  assert.throws(() => sqlSessions([sessions[0], sessions[0], sessions[2]], observations, 'tripdex_fresh'));
  for (const patch of [{ pid: 0 }, { database: 'other' }, { username: 'td2_admin' }, { sessionUser: 'td2_admin' },
    { defaultIsolation: 'serializable' }, { transactionIsolation: 'repeatable read' }, { readOnly: 'off' }])
    assert.throws(() => sqlSessions([{ ...sessions[0], ...patch }, ...sessions.slice(1)], observations, 'tripdex_fresh'));
  for (const patch of [{ pid: 999 }, { database: 'other' }, { username: 'td2_admin' }, { blockers: [102] }, { blockers: null }])
    assert.throws(() => sqlSessions(sessions, [{ ...observations[0], ...patch }, ...observations.slice(1)], 'tripdex_fresh'));
  assert.throws(() => sqlSessions(sessions, observations.slice(0, 2), 'tripdex_fresh'));
});
