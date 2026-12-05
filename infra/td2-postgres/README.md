# TD2 PostgreSQL qualification (lot 5B)

This environment belongs only to `tripdex-td2-pg`. PostgreSQL 17 supplies all SQL features used by the inspected TripDex queries; it remains supported through 2029 ([official versioning](https://www.postgresql.org/support/versioning/)). The official `postgres:17-bookworm` tag selects the available 17 patch. `pin-image` then records its immutable image ID/repository digest and writes that digest into the ignored Compose environment before creation. Qualification checks the actual SQL server major version.

This lot creates no TripDex schema, migration history, seed or travel fixture. Both application `public` schemas must remain empty. Only the separate `td2_guard` marker schema exists. The launcher accepts qualification operations only; application commands and lot 5C tests are not enabled.

## Review before creation

Review [compose.yaml](./compose.yaml), [init.sql](./init.sql), [launcher.mjs](./launcher.mjs) and [guard.mjs](./guard.mjs). No bootstrap command below was executed by their author. Use the existing local Docker Desktop Linux engine, with the approved inventory and free port rechecked by the orchestrator. Never remove or alter an unrelated container, volume or network to make these commands succeed.

The named volume is `tripdex-td2-pg-data`; the dedicated bridge retains the identifier `tripdex-td2-pg-isolated` but uses `internal: false`. Docker Desktop did not actually publish the port with `internal: true`, despite the configured binding. TCP 55432 must be effectively published only on 127.0.0.1. This bridge does not guarantee egress isolation; the protections here are dedicated project resources, loopback-only publication and the qualification guards. CPU is limited to 2, memory/swap total to 2 GiB and processes to 128; restart is disabled. There is no Docker socket mount, host namespace or privileged mode. A configured binding alone is insufficient: qualification still requires the effective `NetworkSettings.Ports` publication.

Secrets, marker, explicit URL files, image digest and pinned container ID reside only under `artifacts/td2-postgres/`, already excluded by the root `.gitignore`. Passwords never appear in command arguments or launcher output. Files are created with restrictive file modes; Windows ACL behavior depends on the local filesystem. Do not copy secret files into documentation or tool output.

New secret/marker files contain no line terminator. Bootstrap also strips CR, LF and spaces explicitly with SQL `btrim(..., E'\r\n ')`. The earlier SQL `trim` expression did not remove LF, unlike the launcher's JavaScript `trim`, and could therefore create a different runtime password/marker. Editing the bootstrap does not repair or reinitialize an existing volume; any narrowly approved reconciliation of this new environment remains an orchestrator operation.

## Commands from the repository root (PowerShell)

Pure checks, without Docker, providers, PostgreSQL or application imports:

```powershell
node --test infra/td2-postgres/guard.test.mjs
node --check infra/td2-postgres/launcher.mjs
node --check infra/td2-postgres/sql-worker.mjs
git diff --check
```

Only after configuration review, the orchestrator may prepare local secrets, pull and pin the image, then create this new environment:

```powershell
node infra/td2-postgres/launcher.mjs prepare
$td2Docker = Join-Path $env:LOCALAPPDATA 'Programs/DockerDesktop/resources/bin/docker.exe'
& $td2Docker --context desktop-linux pull postgres:17-bookworm
node infra/td2-postgres/launcher.mjs pin-image
& $td2Docker --context desktop-linux compose --env-file artifacts/td2-postgres/compose.env -f infra/td2-postgres/compose.yaml config --quiet
& $td2Docker --context desktop-linux compose --env-file artifacts/td2-postgres/compose.env -f infra/td2-postgres/compose.yaml up --detach --wait
$td2ContainerId = & $td2Docker --context desktop-linux container inspect --format '{{.Id}}' tripdex-td2-pg
node infra/td2-postgres/launcher.mjs pin-container $td2ContainerId artifacts/td2-postgres/tripdex_fresh.url artifacts/td2-postgres/tripdex_upgrade.url
node infra/td2-postgres/launcher.mjs qualify tripdex_fresh artifacts/td2-postgres/tripdex_fresh.url
node infra/td2-postgres/launcher.mjs qualify tripdex_upgrade artifacts/td2-postgres/tripdex_upgrade.url
```

Every command must succeed before the next step. `prepare` refuses an existing local directory; image/container pinning refuses replacement of an existing pin. A failed partial bootstrap is a checkpoint to investigate, not authorization to delete a volume or rerun initialization. No reset or deletion command is provided.

After qualification, stop and restart only this container without deleting its volume or changing its pinned identity:

```powershell
& $td2Docker --context desktop-linux compose --env-file artifacts/td2-postgres/compose.env -f infra/td2-postgres/compose.yaml stop postgres
& $td2Docker --context desktop-linux compose --env-file artifacts/td2-postgres/compose.env -f infra/td2-postgres/compose.yaml start --wait postgres
node infra/td2-postgres/launcher.mjs qualify tripdex_fresh artifacts/td2-postgres/tripdex_fresh.url
node infra/td2-postgres/launcher.mjs qualify tripdex_upgrade artifacts/td2-postgres/tripdex_upgrade.url
```

Qualification requires an explicit URL file argument; there is no fallback to process `DATABASE_URL`, `.env`, Supabase, `PG*` variables or admin credentials. URL host, port, database, role, password and every option are checked before Docker access or a connection. Docker context must point to the fixed local Linux named pipe. Container ID, labels, pinned image, health, effective ports, resource limits, read-only bootstrap/secret mounts and exclusive dedicated bridge membership are checked before the SQL worker starts. SQL then checks marker, actual database/session user, role restrictions, server version, ownership and absence of application relations.

The fixed SQL worker runs in a child with a small OS environment whitelist, no inherited Node flags or test opt-ins, no dotenv and no application imports. It opens three independent connections with distinct backend PIDs: two qualification sessions and a separate observer. All transactions are read-only. Each session checks `SHOW default_transaction_isolation`, `SHOW transaction_isolation` (both must be `read committed`) and read-only state. The observer reads `pg_stat_activity` and `pg_blocking_pids` for these three owned PIDs; this proves observation access, not an actual lock race. Qualification also denies runtime CREATE in public/guard schemas, client CONNECT and non-admin role membership. External `NODE_OPTIONS`, Docker endpoint overrides and database/provider variables are not inherited. Failure output contains safe codes only.

Failure codes distinguish approved guard failures, `SQL_IMPORT_FAILED`, and a limited allowlist of PostgreSQL SQLSTATE values, such as `SQLSTATE_28P01` (authentication) or `SQLSTATE_42501` (permission). Worker messages are validated again by the launcher. Raw PostgreSQL messages, paths, URLs, credentials and arbitrary error properties are never forwarded.

## Role ownership and lot 5C boundary

`td2_admin` is the bootstrap superuser and owns the guard schema; its password is separate from runtime. `td2_owner` is a NOLOGIN, non-superuser database owner. `td2_runtime` can log in, connect to the two target databases and read their guard marker; it is neither owner nor superuser, has no role memberships and cannot bypass RLS. `anon`/`authenticated` are restricted NOLOGIN client roles with no application grants.

Future migrations must explicitly separate privileged setup (extensions/roles where required) from application ownership, using the intended owner rather than creating all objects as runtime or silently relying on bootstrap BYPASSRLS. Current TripDex RLS assumptions and any runtime grants/policies must be assessed in lot 5C; this lot does not introduce permissive policies or pretend runtime can already run application tests. Fresh initialization and upgrade-history rehearsal remain separate future operations against their explicitly qualified databases, following the Prisma 8 workflow. Neither the launcher nor qualification enables them.
