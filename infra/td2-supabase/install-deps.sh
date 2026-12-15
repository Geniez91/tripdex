#!/bin/sh
set -eu
cp /manifests/package.json /manifests/package-lock.json /suite/
mkdir -p /suite/apps/api /suite/apps/web
cp /manifests/apps/api/package.json /suite/apps/api/
cp /manifests/apps/web/package.json /suite/apps/web/
cd /suite
umask 077
config_dir=$(mktemp -d /tmp/td2-npm-config.XXXXXX)
trap 'rm -f -- "$config_dir/user.npmrc" "$config_dir/global.npmrc"; rmdir -- "$config_dir"' EXIT
: > "$config_dir/user.npmrc"
: > "$config_dir/global.npmrc"
env -i PATH="$PATH" HOME=/tmp PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 \
  npm ci --registry=https://registry.npmjs.org/ --userconfig="$config_dir/user.npmrc" --globalconfig="$config_dir/global.npmrc" \
  --cache=/tmp/td2-npm-cache --ignore-scripts --include=dev --include=optional --no-audit --no-fund
cmp /manifests/package-lock.json /suite/package-lock.json
