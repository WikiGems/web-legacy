#!/usr/bin/env bash
set -euo pipefail

# Use both sides of moves. Unknown inputs and manual runs get every check.
web=false
demo=false
rust=false
all() { web=true; demo=true; rust=true; }
if [[ -z ${1:-} || $1 =~ ^0+$ ]] || ! git rev-parse --verify --quiet "$1^{commit}" >/dev/null; then
  all
else
  files=$(mktemp)
  trap 'rm -f "$files"' EXIT
  git diff --no-renames --name-only -z "$1" HEAD > "$files"
  while IFS= read -r -d '' file; do
    case "$file" in
      apps/demo-web/src/contract.generated.ts|apps/demo-server/*|packages/simulation/*|scripts/demo-contract.ts)
        demo=true; rust=true ;;
      apps/demo-web/*) demo=true ;;
      programs/*|Cargo.*|Anchor.toml|scripts/fetch-test-programs.ts)
        rust=true; web=true ;;
      scripts/build-demo-server.ts|scripts/demo.ts) demo=true; rust=true; web=true ;;
      apps/web/*|apps/server/*|packages/domain/*|packages/contracts/*|packages/client/*|worker/*|migrations/*|infra/*|tests/*|wrangler.jsonc|vitest.config.ts)
        web=true ;;
      docs/*|*.md) ;;
      *) all ;;
    esac
  done < "$files"
fi
printf 'web=%s\ndemo=%s\nrust=%s\n' "$web" "$demo" "$rust"
