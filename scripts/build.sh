#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
dist_root="$project_root/dist"

rm -rf "$dist_root"
mkdir -p "$dist_root/server" "$dist_root/.openai"
cd "$project_root"
node scripts/build.mjs
cp "$project_root/worker/probe.wasm" "$dist_root/server/probe.wasm"
cp "$project_root/.openai/hosting.json" "$dist_root/.openai/hosting.json"

# Ship the applied migration history with the deployment artifact.
mkdir -p "$dist_root/.openai/drizzle/meta"
cp "$project_root"/drizzle/*.sql "$dist_root/.openai/drizzle/"
cp "$project_root/drizzle/meta/_journal.json" "$dist_root/.openai/drizzle/meta/_journal.json"

echo "Built $dist_root"
