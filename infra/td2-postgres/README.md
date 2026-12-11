# TD2 PostgreSQL qualification (lot 5B)

This environment belongs only to `tripdex-td2-pg`. PostgreSQL 17 supplies all SQL features used by the inspected TripDex queries; it remains supported through 2029 ([official versioning](https://www.postgresql.org/support/versioning/)). The official `postgres:17-bookworm` tag selects the available 17 patch. `pin-image` then records its immutable image ID/repository digest and writes that digest into the ignored Compose environment before creation. Qualification checks the actual SQL server major version.

The lot 5B commands create no TripDex schema, migration history, seed or travel fixture. Their qualification requires both application `public` schemas to remain empty. Only the separate `td2_guard` marker schema exists at that stage. The closed lot 5C commands described below are a separate, explicitly authorized workflow; arbitrary application commands and lot 5E tests remain disabled. Lot 5D uses its own allowlist below.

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

Migrations must explicitly separate privileged setup from application ownership. No permissive runtime RLS policies are introduced. A runtime qualification proves connection/role/catalog access, not authorization to read private application rows or execute the later business/concurrency suites.

## Lot 5C: closed maintenance operations

The installed versions inspected for this rehearsal are Prisma CLI `8.0.0-rc.12` and PostgreSQL ORM `8.0.0-rc.8`. Offline `migration check` validated all 16 packages and the graph; offline `db migrate --show --from 1273… --to e667…` selected the eight expected migrations. These are repository/package proofs, not evidence that a database was initialized or upgraded.

Run `artifacts-check` to re-emit both contracts offline into ignored copies under `artifacts/td2-postgres-offline/runs/`. Each copy includes the API's npm manifest from the same revision as its contract: the historical Git revision for the upgrade baseline and the current API workspace for the current contract. Prisma uses the nearest manifest to choose its import paths. Without the API manifest it finds the monorepo root instead and emits unresolved `@internal/*` imports. Keep the output inside the staged npm context; do not rewrite generated imports or add TypeScript aliases.

The check uses installed packages and the isolated config without database credentials. It compares JSON structurally and declarations exactly after CRLF-to-LF normalization, checks that the four public `@prisma/orm-postgres` imports resolve, and typechecks each declaration with `skipLibCheck: false`. It does not read the PostgreSQL secrets directory or overwrite versioned artifacts.

The report distinguishes errors in the generated declaration from errors in its full type dependency graph. With the installed toolchain, both generated declarations match their references and have no direct errors, but strict graph checking reports 20 `TS2503` errors (missing `Temporal` namespace) in the installed PostgreSQL target declarations. The same errors occur with the versioned API declaration. `artifacts-check` still fails strict validation in that case; it does not suppress these diagnostics.

The Product Owner accepted the lot 5C checkpoint with this reservation. Contract reproducibility and the local PostgreSQL validations passed; strict checking of Prisma's transitive declarations remains open.

The historical source is pinned to commit `2eb63791ccfe094ffab517f88028837b91688b7c`, whose actual contract storage hash is `1273dac3f4a52ea218b71d2d1995c8b4e8d9ed6df2297b8252ec6e2413da52a9`. The current hash is `e66716fdb0c2095251d6b2fa4138f5d3e4ba0861e6ced00fefc85433dcc7ba6d`. Lagging `refs/db.json` files are not treated as database state. All operations inspect the real database marker.

Each online operation rechecks the explicit runtime URL, pinned Docker identity and SQL cluster marker, then checks the identical database/marker again on its privileged bootstrap connection before provisioning anything. The second explicit argument is the existing local `admin-password` file, not a stored admin URL. The administrator credential remains in memory in the launcher/bootstrap worker and is never passed to Prisma or seeds. An earlier proposal to write admin URLs was rejected by automatic approval review and was removed; that capability is not implemented.

An atomic project-wide `maintenance.lock` file serializes fresh and upgrade operations before any online step; a database advisory lock is an additional per-database guard. The worker checks the actual marker, table/data fingerprints and approval receipt in a read-only transaction before provisioning the restricted local `td2_migrator` role. An existing migrator must be NOLOGIN with a NULL password, restricted flags, no unexpected direct ACLs and only the non-admin, non-inheriting SET membership to `td2_owner`. Its new random password stays in memory and expires after 30 minutes. The role has no superuser, BYPASSRLS, CREATE ROLE/DB or replication privilege. Explicit CONNECT grants name only the two dedicated databases; pre-existing PUBLIC CONNECT on `template1` remains a theoretical direct-connection capability. The launcher rejects every other target; it does not modify template databases or the runtime role.

Prisma/seeds receive only the migrator URL with one internally generated startup option, `-c role=td2_owner`. Before execution, a `pg` session using that exact URL must prove `current_user=td2_owner`, `session_user=td2_migrator` and the selected database. The inspected installed driver passes its URL to `pg` as `connectionString`; the installed URL parser preserves this fixed startup option. No user-supplied URL query options are accepted. Connection role and object ownership remain distinct from runtime. Table owners can bypass their own RLS for trusted maintenance; runtime remains non-owner and NOBYPASSRLS.

The migrator is returned to NOLOGIN with a NULL password in `finally`, and that state is checked before successful completion. The membership/CONNECT grants remain for the retired role, not for runtime. A failure does not reset a database. There is no parent timer that kills the worker mid-maintenance. CLI executions have a 180-second limit; a timeout, signal, killed process or output-limit termination is `MAINTENANCE_CLI_INTERRUPTED`. Even if role retirement succeeds, that ambiguous case retains the project lock for reconciliation of any sessions/descendants. The inspected ORM CLI's captured subprocess helper belongs to scaffolding, not these fixed db init/migrate/verify routes; seeds are fixed compiled source processes. This inspection is not a promise about arbitrary future CLI versions. A killed parent/worker or `MAINTENANCE_CLEANUP_REQUIRED` also leaves a checkpoint requiring review of process/session, role, marker, temporary metadata grants and fixture state before the orchestrator removes its own stale lock. No automatic stale-lock reset is implemented. Password expiry is a backstop, not proof cleanup ran.

Prisma configs and generated output live only in ignored per-operation directories. Their configs do not import dotenv. Seeds are compiled from the selected current source files into that isolated directory; `DOTENV_CONFIG_PATH` points to a controlled empty file, development auth is disabled, and only the closed base/Disney/Universal seed selections are available. No ambient `PG*`, Supabase settings or Node loaders are inherited. Seed executions receive the migrator credential, never the administrator credential.

Preview outputs are sanitized before writing. Approval receipts bind the source fingerprint (contract, migration tree, seed source/data and the complete infra directory including executed modules), database-state fingerprint, container ID, SHA256 of the cluster marker, database, actual origin/destination hashes, operation and sanitized preview digest. They contain neither the marker value nor credentials. Applying requires the exact approval hash printed by the corresponding preview; changed inputs fail closed. Migration failure may leave earlier atomic migrations committed. A new foundation preview accepts intermediate markers on the reviewed seven-edge path and proposes only the remaining edges, never resetting or reapplying completed migrations. The progression phase requires the seventh edge's exact marker.

Commands below are a sequence for the orchestrator after review, not a claim they ran. Use full 64-character receipt hashes printed by previews in place of the descriptive placeholders. No command accepts arbitrary SQL, executable paths, migration targets or test files.

```powershell
node infra/td2-postgres/launcher.mjs artifacts-check

node infra/td2-postgres/launcher.mjs fresh-preview artifacts/td2-postgres/tripdex_fresh.url artifacts/td2-postgres/admin-password
# Review the sanitized preview file and its source/target before applying.
node infra/td2-postgres/launcher.mjs fresh-init artifacts/td2-postgres/tripdex_fresh.url artifacts/td2-postgres/admin-password <FRESH_PREVIEW_HASH>

node infra/td2-postgres/launcher.mjs upgrade-preview artifacts/td2-postgres/tripdex_upgrade.url artifacts/td2-postgres/admin-password
node infra/td2-postgres/launcher.mjs upgrade-init artifacts/td2-postgres/tripdex_upgrade.url artifacts/td2-postgres/admin-password <UPGRADE_INIT_PREVIEW_HASH>
node infra/td2-postgres/launcher.mjs upgrade-fixtures artifacts/td2-postgres/tripdex_upgrade.url artifacts/td2-postgres/admin-password
node infra/td2-postgres/launcher.mjs upgrade-migrations-preview artifacts/td2-postgres/tripdex_upgrade.url artifacts/td2-postgres/admin-password foundation
node infra/td2-postgres/launcher.mjs upgrade-migrate artifacts/td2-postgres/tripdex_upgrade.url artifacts/td2-postgres/admin-password foundation <FOUNDATION_PREVIEW_HASH>
node infra/td2-postgres/launcher.mjs progression-fixtures artifacts/td2-postgres/tripdex_upgrade.url artifacts/td2-postgres/admin-password
node infra/td2-postgres/launcher.mjs upgrade-migrations-preview artifacts/td2-postgres/tripdex_upgrade.url artifacts/td2-postgres/admin-password progression
node infra/td2-postgres/launcher.mjs upgrade-migrate artifacts/td2-postgres/tripdex_upgrade.url artifacts/td2-postgres/admin-password progression <PROGRESSION_PREVIEW_HASH>

node infra/td2-postgres/launcher.mjs qualify-postinit tripdex_fresh artifacts/td2-postgres/tripdex_fresh.url artifacts/td2-postgres/admin-password
node infra/td2-postgres/launcher.mjs qualify-postinit tripdex_upgrade artifacts/td2-postgres/tripdex_upgrade.url artifacts/td2-postgres/admin-password
node infra/td2-postgres/launcher.mjs verify-upgrade-preseed artifacts/td2-postgres/tripdex_upgrade.url artifacts/td2-postgres/admin-password
node infra/td2-postgres/launcher.mjs seed-catalogs tripdex_fresh artifacts/td2-postgres/tripdex_fresh.url artifacts/td2-postgres/admin-password
node infra/td2-postgres/launcher.mjs seed-catalogs tripdex_upgrade artifacts/td2-postgres/tripdex_upgrade.url artifacts/td2-postgres/admin-password
```

`qualify-postinit` checks the populated target, current contract, schema and runtime identity; it can also run after seeds. The original `qualify` command still rejects populated application schemas. Run the separate `verify-upgrade-preseed` command before seeds to compare historical fixtures and verify the eight ledger entries. Catalog synchronization intentionally changes the pre-seed snapshot. The seed operation checks its own preservation and returns a fresh schema digest after seeding. Compare fresh/upgrade schema digests explicitly.

Post-init qualification also executes a fixed identity SELECT through a staged build of the actual application Prisma database module under `td2_runtime`. Prisma's first-use marker verification needs metadata access. The owner first verifies absence of existing runtime marker privileges, then temporarily grants only USAGE on `prisma_contract` and SELECT on `prisma_contract.marker`; `finally` revokes both and verifies absence again. No private/business table grant or policy is added. An interrupted worker requires reconciliation of those metadata grants. The proof uses the runtime URL in a separate clean process, never the administrator/migrator URL; it proves Prisma connection/marker/query compatibility, not private-data authorization.

Upgrade evidence includes sanitized real `migration log` output and verification of the eight ordered package hashes/from/to identities in the live ledger. Seed logs use distinct pass numbers. Catalog stages and a complete second pass prove seed idempotence separately. These are schema/data maintenance proofs, not the lot 5D business suites or lot 5E concurrency proof.
## Lot 5D: local business integrations

Build the API locally before running `fresh-integration <fresh-url-file> <admin-password-file> <suite>` with the launcher. Only the reviewed suite names in [maintenance-plan.mjs](./maintenance-plan.mjs) are accepted, and the database is always `tripdex_fresh`. Run serially. The launcher qualifies the target before each suite, gives the test child only the temporary non-superuser maintenance connection, filters its environment, and blocks non-loopback TCP connections in the child. HTTP tests use local NestJS and mocked Auth/Storage; this is not a review of real Supabase authorization.

The launcher preserves the sanitized report and exits nonzero on failure, missing/skipped scenarios, an invalid report or fixture drift. On drift or unproven integrity it retains `maintenance.lock`, blocking subsequent database operations even after restart. Before removing that lock, obtain explicit authorization, verify no worker/session is still active, and reconcile the reported fixture state on the qualified target. No automatic unlock, reset or fixture deletion is performed for drift. Offline artifact checks do not use the database lock.

The trips and city-photo suites use scoped fictitious setup and cleanup. The `sql-roles` check separately uses `SET LOCAL ROLE` for direct denials and `catalogs` checks the existing catalog without seeds. The privacy and preference suites' privileged cases are not run through the application child: direct denial is checked separately, and migration rehearsal is not replayed. The Disney re-seeding suite, storage and lot 5E scripts are not in the lot 5D allowlist.
## Lot 5E: transaction concurrency

Reuse the API build and invoke the launcher with `fresh-concurrency <fresh-url-file> <admin-password-file> <suite>`. Only `photo-contest-vote-concurrency` and `place-materialization-concurrency` are accepted. Opt-in flags are assigned by the launcher, never inherited. The target is always `tripdex_fresh`; the child inherits the same loopback and credential protections as lot 5D.

Inspect the sanitized TAP log: the expected totals are respectively 10 and 3 passes (one parent test per suite), with zero skips, failures or cancellations. The scenarios assert transaction isolation, database and SQL role identities. Wait cases assert the expected blocker PID through `pg_blocking_pids` using an independently connected observer. Require `fixtureIntegrity: true` in both results; do not reset on a discrepancy.
