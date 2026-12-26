#!/usr/bin/env bash
set -euo pipefail

[[ $# == 1 ]] || { echo "Expected one VSIX" >&2; exit 1; }
entries="$(unzip -Z1 "$1")"
if grep -E 'extension/node_modules/@duckdb/|\.node$' <<< "$entries"; then
  echo "The VSIX must not bundle host-specific native binaries." >&2
  exit 1
fi

# A missing bundled dependency must not resolve from the checkout.
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
unzip -q "$1" -d "$scratch"
# Simulate SQLTools' data directory using only the pinned native package.
export HOME="$scratch" XDG_DATA_HOME="$scratch" IS_NODE_RUNTIME=1 EXT_NAMESPACE=sqltools
data="$scratch/vscode-sqltools"
if [[ "$OSTYPE" == darwin* ]]; then data="$scratch/Library/Application Support/vscode-sqltools"; fi
mkdir -p "$data/node_modules/@duckdb"
ln -s "$PWD/node_modules/@duckdb/node-api" "$data/node_modules/@duckdb/node-api"

cd "$scratch/extension"
node <<'NODE'
const assert = require('node:assert/strict');
const drivers = new Map();
require('./out/ls/plugin.js').default.register({ getContext: () => ({ drivers }) });
const Driver = drivers.get('DuckDB');
const db = new Driver({ id: 'smoke', driver: 'DuckDB', database: ':memory:' }, async () => []);
async function check() {
  await db.checkDependencies();
  const [result] = await db.query('SELECT version() AS engine, 42 AS answer');
  const version = require('./package.json').devDependencies['@duckdb/node-api'];
  assert.deepEqual(result.results, [{ engine: 'v' + version.split('-')[0], answer: 42 }]);
}
check().finally(() => db.close()).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
NODE
