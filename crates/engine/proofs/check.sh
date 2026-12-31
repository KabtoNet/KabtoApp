#!/bin/sh
# sh crates/engine/proofs/check.sh RATTLE      RATTLE: a copy of github.com/anthropics/rattle in which AnTT is built (README.md)
set -e
here=$(cd "$(dirname "$0")" && pwd); antt=$(cd "${1:?where is Rattle?}/antt" && pwd)
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
cp -r "$here/src" "$work/src"
printf '{"name": "kabto", "mounts": {"std": "%s/lib"}}\n' "$antt" > "$work/antt-project.json"
cd "$work"
ANTT_CACHE_DIR="$work/cache" "$antt/target/release/antt" check src
