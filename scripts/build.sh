#!/usr/bin/env bash
set -euo pipefail

repo_root="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
output_path="${1:-$repo_root/bin/famplan}"

case "$output_path" in
  /*) ;;
  *) output_path="$PWD/$output_path" ;;
esac

if ! command -v go >/dev/null 2>&1; then
	 echo "Go is required to build Famplan" >&2
	 exit 1
fi

mkdir -p "$(dirname -- "$output_path")"
go build -o "$output_path" "$repo_root/cmd/famplan"
echo "built $output_path"
