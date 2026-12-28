#!/usr/bin/env bash
set -euo pipefail

[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]]
[[ ${PR_BASE_SHA:-} =~ ^[0-9a-f]{40}$ ]]
[[ ${POSTGRES_CAMPAIGN:-} == planner || ${POSTGRES_CAMPAIGN:-} == full ]]
git merge-base --is-ancestor "$PR_BASE_SHA" HEAD

root=$(pwd)
container=
baseline=
cleanup() {
  local result=$?
  if [[ -n $container ]]; then docker rm -fv "$container" >/dev/null || result=1; fi
  if [[ -n $baseline ]]; then
    rm -f -- "$baseline/contract.prisma" "$baseline/contract.json" "$baseline/contract.d.ts" "$baseline/prisma.config.ts"
    rmdir -- "$baseline" || result=1
  fi
  exit "$result"
}
trap cleanup EXIT

password=$(openssl rand -hex 24)
echo "::add-mask::$password"
export POSTGRES_PASSWORD="$password"
container=$(docker run -d --rm -p 127.0.0.1::5432 -e POSTGRES_PASSWORD \
  -e POSTGRES_USER=td4_test -e POSTGRES_DB=tripdex_td4_ephemeral \
  postgres@sha256:1eff563f6c868b9b433566e9f3cf6e5c79fbd3b95bf70ec7277d376cdbfc50d7)
unset POSTGRES_PASSWORD
[[ $container =~ ^[0-9a-f]{64}$ ]]
binding=$(docker port "$container" 5432/tcp)
[[ $binding =~ ^127\.0\.0\.1:([0-9]+)$ ]]
port=${BASH_REMATCH[1]}

sql() {
  docker exec "$container" psql -X -qAt -v ON_ERROR_STOP=1 -U td4_test -d "$1" -c "$2"
}

for (( attempt=0; attempt<30; attempt++ )); do
  if docker exec "$container" pg_isready -q -h 127.0.0.1 -U td4_test -d tripdex_td4_ephemeral; then break; fi
  sleep 1
done
(( attempt < 30 ))

qualify() {
  local database=$1 identity
  identity=$(sql "$database" "SELECT current_database(), current_user, current_setting('server_version_num')::int / 10000, current_setting('transaction_isolation'), (SELECT count(*) FROM pg_tables WHERE schemaname = 'public')")
  [[ $identity == "$database|td4_test|17|read committed|0" ]]
  export DATABASE_URL="postgresql://td4_test:$password@127.0.0.1:$port/$database"
  echo "::add-mask::$DATABASE_URL"
  printf 'Qualified PostgreSQL 17: %s, empty schema, loopback only.\n' "$database"
}

qualify tripdex_td4_ephemeral
sql tripdex_td4_ephemeral 'CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;'
export DOTENV_CONFIG_PATH=/dev/null
export NODE_OPTIONS="--import=$root/infra/td2-postgres/integration-loopback.mjs"
unset DIRECT_URL RUN_STORAGE_INTEGRATION RUN_PHOTO_CONTEST_CONCURRENCY RUN_PLACE_MATERIALIZATION_CONCURRENCY
prisma="$root/node_modules/.bin/prisma"
cd apps/api

storage_hash() {
  node -e 'const fs=require("node:fs"); const c=JSON.parse(fs.readFileSync(0)); if (!/^[a-f0-9]{64}$/.test(c.storage?.storageHash ?? "")) process.exit(1); console.log(c.storage.storageHash)'
}

base_hash=$(git show "$PR_BASE_SHA:apps/api/src/prisma/contract.json" | storage_hash)
head_hash=$(storage_hash < src/prisma/contract.json)
if [[ $base_hash == "$head_hash" && -n $(git diff --name-only "$PR_BASE_SHA" HEAD -- migrations/app migrations/snapshots) ]]; then
  echo 'Migration files changed without a new storage hash; this upgrade needs an explicitly reviewed baseline.' >&2
  exit 1
fi

run_suite() {
  local report
  report=$(mktemp)
  if node --test --test-reporter=tap --test-concurrency=1 "$@" | tee "$report" &&
      grep -Eq '^# tests [1-9][0-9]*$' "$report" && grep -qx '# skipped 0' "$report"; then
    rm -f -- "$report"
  else
    rm -f -- "$report"
    return 1
  fi
}

"$prisma" db init --dry-run
"$prisma" db init --yes
"$prisma" db verify
npm run build
run_suite test/trip-projects.integration.mjs
if [[ $POSTGRES_CAMPAIGN == full ]]; then
  run_suite test/personal-collections.integration.mjs
fi

if [[ $base_hash != "$head_hash" ]]; then
  sql tripdex_td4_ephemeral 'CREATE DATABASE tripdex_ci_upgrade'
  qualify tripdex_ci_upgrade
  baseline=$(mktemp -d "$PWD/.td5-baseline.XXXXXX")
  for file in contract.prisma contract.json contract.d.ts; do
    git show "$PR_BASE_SHA:apps/api/src/prisma/$file" > "$baseline/$file"
  done
  cat > "$baseline/prisma.config.ts" <<'EOF'
import { fileURLToPath } from 'node:url';
import { definePrismaConfig } from '@prisma/cli-engine';
import { defineConfig as postgres } from '@prisma/orm-postgres/config';
export default definePrismaConfig({
  orm: postgres({
    contract: fileURLToPath(new URL('./contract.prisma', import.meta.url)),
    db: { connection: process.env.DATABASE_URL },
  }),
});
EOF
  "$prisma" db init --dry-run --config "$baseline/prisma.config.ts"
  "$prisma" db init --yes --config "$baseline/prisma.config.ts"
  "$prisma" db migrate --show --to "$head_hash"
  "$prisma" db migrate --yes --to "$head_hash"
  "$prisma" db verify
else
  echo 'Storage contract unchanged: no upgrade edge from the PR base.'
fi

if [[ $POSTGRES_CAMPAIGN == full ]]; then
  sql tripdex_td4_ephemeral 'CREATE DATABASE tripdex_ci_catalog'
  qualify tripdex_ci_catalog
  "$prisma" db init --dry-run
  "$prisma" db init --yes
  "$prisma" db verify
  # The rollback integration uses the canonical synthetic development user.
  NODE_ENV=test DEV_AUTH_ENABLED=true node dist/prisma/seed.js
  run_suite \
    test/{database,users,places,place-materialization,community,community-activity,community-country-explorer,privacy,preferences,relationships,traveler-discovery,inspiration,travel-activity,photo-contests,weekly-photo-contest}.integration.mjs
  # Profile comparisons require catalog Places that belong to a Collection.
  node dist/prisma/seed-disney-cli.js
  run_suite test/traveler-profile.integration.mjs
fi
