#!/usr/bin/env bash
set -euo pipefail

repo_root="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
runtime_dir="$(mktemp -d "${TMPDIR:-/tmp}/famplan-e2e.XXXXXX")"
db_path="$runtime_dir/famplan.db"
server_pid=""

cleanup() {
  if [[ -n "$server_pid" ]]; then
    kill "$server_pid" 2>/dev/null || true
    wait "$server_pid" 2>/dev/null || true
  fi
  rm -f -- "$db_path" "$db_path-shm" "$db_path-wal"
  rmdir -- "$runtime_dir" 2>/dev/null || true
}
trap cleanup EXIT

(
  cd "$repo_root"
  FAMPLAN_ADDR=127.0.0.1:8080 \
    FAMPLAN_DB="$db_path" \
    FAMPLAN_RESET_DB=1 \
    go run ./cmd/famplan
) &
server_pid=$!

for _ in {1..120}; do
  if curl --silent --fail http://127.0.0.1:8080/api/health >/dev/null; then
    break
  fi
  if ! kill -0 "$server_pid" 2>/dev/null; then
    wait "$server_pid"
    exit 1
  fi
  sleep 0.25
done

if ! curl --silent --fail http://127.0.0.1:8080/api/health >/dev/null; then
  echo "Famplan backend did not become healthy" >&2
  exit 1
fi

# The normal development seed gives us the real password hashes and users.
# Move one seeded member into a second household so the E2E test can exercise
# household isolation without adding a test-only application endpoint.
sqlite3 "$db_path" <<'SQL'
INSERT INTO households (id, name, timezone, created_at)
VALUES (2, 'Mathilda household', 'Europe/Berlin', '2026-08-25T00:00:00Z');

UPDATE household_members
SET household_id = 2
WHERE user_id = (SELECT id FROM users WHERE username = 'mathilda');
SQL

wait "$server_pid"
