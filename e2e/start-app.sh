#!/usr/bin/env bash
set -euo pipefail

repo_root="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
runtime_dir="$(mktemp -d "${TMPDIR:-/tmp}/famplan-e2e.XXXXXX")"
state_dir="$runtime_dir/cloudflare-state"

cleanup() {
  rm -rf -- "$runtime_dir"
}
trap cleanup EXIT

cd "$repo_root/famplan"
export BETTER_AUTH_SECRET="famplan-e2e-secret"
export SEED_DEMO_DATA=true
export CLOUDFLARE_VITE_PERSIST_STATE_PATH="$state_dir"

pnpm run db:migrate:local -- --persist-to "$state_dir"
exec pnpm dev --host 127.0.0.1 --port 5173
