#!/usr/bin/env bash
set -euo pipefail

repo_root="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
output_path="${1:-$repo_root/bin/famplan}"

case "$output_path" in
  /*) ;;
  *) output_path="$PWD/$output_path" ;;
esac

if ! command -v pnpm >/dev/null 2>&1; then
  echo "pnpm is required to build the frontend" >&2
  exit 1
fi

if ! command -v go >/dev/null 2>&1; then
  echo "Go is required to build Famplan" >&2
  exit 1
fi

pnpm --dir "$repo_root/web" run build

index_path="$repo_root/internal/webui/dist/index.html"
if ! grep -Eq '<script[^>]*type="module"' "$index_path"; then
  echo "frontend build did not produce a module entrypoint in $index_path" >&2
  exit 1
fi

if ! find "$repo_root/internal/webui/dist/assets" -type f -print -quit | grep -q .; then
  echo "frontend build did not produce embedded assets" >&2
  exit 1
fi

generated_embed="$repo_root/internal/webui/assets_gen.go"
cleanup() {
  rm -f -- "$generated_embed"
}
trap cleanup EXIT

go run "$repo_root/internal/webui/cmd/embedgen" -output "$generated_embed"
mkdir -p "$(dirname -- "$output_path")"
go build -o "$output_path" "$repo_root/cmd/famplan"
echo "built $output_path"
