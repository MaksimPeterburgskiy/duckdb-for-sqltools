# Developing DuckDB for SQLTools

This extension has two entry points. `src/extension.ts` runs in the VS Code extension host and registers the driver with SQLTools. `src/ls/plugin.ts` runs in the SQLTools language-server process and loads the DuckDB driver.

DuckDB is a native dependency. SQLTools installs the exact `@duckdb/node-api` version declared by the driver into its own dependency directory, using the language-server runtime and machine architecture. The driver reads the exact version from `package.json`'s `devDependencies` at bundle time, so updating the dependency there updates the driver's declaration automatically.

## Requirements

- VS Code 1.87 or newer
- Node.js 22.18 or newer
- Corepack and the pnpm version declared in `package.json`
- SQLTools installed in the VS Code profile used for extension debugging

## Install

```sh
corepack enable
pnpm install --frozen-lockfile
```

Use `pnpm install` without `--frozen-lockfile` only when intentionally changing dependencies and regenerating `pnpm-lock.yaml`. Do not check in a Yarn or npm lockfile.

## Common commands

```sh
pnpm clean
pnpm typecheck
pnpm test
pnpm test:integration
pnpm compile
pnpm watch
pnpm package
```

`pnpm test` runs the unit suite. `pnpm test:integration` opens real DuckDB memory and file databases and exercises the native Node API. `pnpm package` compiles the extension before creating a VSIX.

Run every check used by CI before submitting a change:

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm test:integration
pnpm compile
pnpm package
```

## Debug in VS Code

Open the repository in VS Code and run the **Run Driver Extension** launch configuration. Its pre-launch task runs `pnpm compile`. Use the **pnpm: watch** task when you want the bundles rebuilt after each source change.

The Extension Development Host needs SQLTools with `sqltools.useNodeRuntime` enabled or set to the Node executable path. Add a DuckDB connection there and inspect the **SQLTools** output channel for driver logs. The launch configuration sets `SQLTOOLS_DEBUG_PORT_LS=6099` for language-server debugging.

## Code map

- `src/extension.ts`: SQLTools registration, connection migration, workspace-relative path storage, and token prompts
- `src/ls/driver.ts`: SQLTools driver contract, `DuckDBInstance` and `DuckDBConnection` lifecycle, result conversion, explorer mapping, completion, and definitions
- `src/ls/results.ts` and `src/ls/definitions.ts` handle result conversion and macro definitions for DuckDB 2
- `src/ls/queries.ts`: metadata queries and fully qualified generated SQL
- `connection.schema.json` and `ui.schema.json`: SQLTools Connection Assistant fields
- `test/`: unit and native integration coverage

Keep identifier handling separate from value handling. Generated relation names must quote the catalog, schema, and object independently. Metadata predicate values should use parameters where the SQLTools call path permits them. Never build an identifier from an explorer label alone.

## Test expectations

Changes to connection or query code should cover the relevant cases below:

- repeated and concurrent open/close calls
- connection-before-instance shutdown and reuse of a closed database file
- read-only rejection and writable in-memory databases
- multiple schemas and attached catalogs with duplicate object names
- tables, views, temporary objects, indexes, constraints, sequences, macros, and custom types
- names containing spaces, dots, SQL keywords, Unicode, single quotes, and double quotes
- empty and duplicate-name result columns
- `test_all_types()` values, especially BIGINT, HUGEINT, DECIMAL, BLOB, temporal, LIST, ARRAY, STRUCT, MAP, UNION, ENUM, UUID, BIT, and VARIANT values

CI runs these checks on Ubuntu x64, Ubuntu arm64, Windows x64, and macOS arm64. The Apple Silicon job must load the published native binding without compiling DuckDB from source.

## Connection changes

The canonical saved target is `database`. Keep reading `databaseFilePath` so connections from pre-2.0 releases continue to work. Do not persist a MotherDuck token in a database URI. Ask for the token when connecting unless the user explicitly chooses plaintext storage.

DuckDB options that restrict extensions or external access must be applied while creating the instance. Security settings cannot always be loosened after the instance starts. Tests that share the same cached database path must therefore use compatible instance options or close the prior instance first.

The driver uses `sql_auto_complete()` only when the official `autocomplete` extension is already loaded, as it is by default in the pinned Node build. Merely requesting SQLTools completions never installs or loads that extension.

## Packaging and release

`pnpm package` creates a VSIX without bundling a host-specific DuckDB binary. After the platform matrix passes, CI runs `bash .github/scripts/check-vsix.sh ./*.vsix` on Ubuntu. It unpacks the artifact outside the checkout and executes a query through the bundled plugin using an isolated SQLTools data directory.

Leave the manifest version at the last published release until the workflow runs. GitHub releases are created with the manual **Release** workflow on `main`. Select a patch, minor, or major bump. The workflow commits the version bump together with a generated `CHANGELOG.md` section, reruns the complete platform matrix, packages and verifies the VSIX, attaches it and its SHA-256 checksum to a draft, then publishes the release and tag. If a run fails after version preparation, use **Re-run failed jobs** to retain the release commit. Dispatching a new bump after `main` moves creates a different version.

The release jobs use the protected `release` environment. It must provide the repository-scoped `RELEASE_TOKEN` secret, the `OVSX_PAT` secret (an [Open VSX access token](https://open-vsx.org/user-settings/tokens) for the `MaksimPeterburgskiy` namespace), and the `AZURE_CLIENT_ID` and `AZURE_TENANT_ID` variables of an Azure user-assigned managed identity.

After the platform matrix and packaging pass, the `publish-marketplaces` job publishes the checksum-verified VSIX to the Visual Studio Marketplace and Open VSX; only then is the GitHub release taken out of draft. A marketplace failure leaves the draft in place. Both marketplace commands skip versions that already exist. Marketplace authentication uses Entra ID workload identity federation instead of a PAT: the managed identity has a federated credential trusting this repository's `release` environment, and its Azure DevOps profile id (printed by the `Report marketplace identity` step) must be a Contributor member of the `MaksimPeterburgskiy` publisher. Open VSX publishing requires the signed Eclipse Foundation Open VSX Publisher Agreement on the account that owns the token.

Before approving a release, install the CI artifact on each supported platform, connect SQLTools to a temporary database, run `SELECT 1`, browse a table and view, disconnect, and confirm the file can be reopened by another process.

See the [VS Code extension publishing guide](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) and the [SQLTools driver source](https://github.com/mtxr/vscode-sqltools) for the host contracts.
