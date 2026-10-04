#!/usr/bin/env bash
set -euo pipefail

repo_root="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
app_dir="$repo_root/app"
runtime_dir="$(mktemp -d "${TMPDIR:-/tmp}/famplan-e2e.XXXXXX")"
state_dir="$runtime_dir/cloudflare-state"
wrangler_log_dir="$runtime_dir/wrangler-logs"

cleanup() {
  rm -rf -- "$runtime_dir"
}
trap cleanup EXIT

if [[ ! -x "$app_dir/node_modules/.bin/wrangler" || ! -x "$app_dir/node_modules/.bin/vite" ]]; then
  pnpm --dir "$app_dir" install --frozen-lockfile --prod=false
fi

mkdir -p -- "$state_dir"
cd "$app_dir"
export BETTER_AUTH_SECRET="famplan-e2e-secret-0123456789-abcdefghi"
# The suite signs in repeatedly from one address against its disposable database.
export AUTH_SIGN_IN_RATE_LIMIT_MAX=50
export AUTH_OAUTH_AUTHORIZATION_RATE_LIMIT_MAX=100
export AUTH_OAUTH_REGISTRATION_RATE_LIMIT_MAX=100
export AUTH_OAUTH_TOKEN_RATE_LIMIT_MAX=100
export BETTER_AUTH_URL="http://127.0.0.1:${FAMPLAN_PORT:-5173}"
export CLOUDFLARE_VITE_PERSIST_STATE_PATH="$state_dir"
export WRANGLER_LOG_PATH="$wrangler_log_dir"
# Keep optimized dependencies under node_modules so React/Babel exclude them.
export FAMPLAN_VITE_CACHE_DIR="$runtime_dir/node_modules/.vite"

"$app_dir/node_modules/.bin/wrangler" d1 migrations apply famplan --local --persist-to "$state_dir"
FAMPLAN_SEED_UNASSIGNED_USER=1 node "$app_dir/scripts/seed-demo.ts"
exec "$app_dir/node_modules/.bin/vite" dev --host 127.0.0.1 --port "${FAMPLAN_PORT:-5173}"
