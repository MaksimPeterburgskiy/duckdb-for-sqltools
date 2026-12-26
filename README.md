<div align="center">

<img src="icons/duckdb-logo.png" alt="DuckDB for SQLTools" width="96" height="96" />

# DuckDB for SQLTools

**Query and explore DuckDB and MotherDuck databases without leaving VS Code.**

[![CI](https://github.com/MaksimPeterburgskiy/duckdb-for-sqltools/actions/workflows/ci.yml/badge.svg)](https://github.com/MaksimPeterburgskiy/duckdb-for-sqltools/actions/workflows/ci.yml)
[![VS Marketplace](https://vsmarketplacebadges.dev/version/MaksimPeterburgskiy.duckdb-for-sqltools.svg?label=VS%20Marketplace&color=fff100&labelColor=444)](https://marketplace.visualstudio.com/items?itemName=MaksimPeterburgskiy.duckdb-for-sqltools)
[![Open VSX](https://img.shields.io/open-vsx/v/MaksimPeterburgskiy/duckdb-for-sqltools?label=Open%20VSX&color=fff100&labelColor=444)](https://open-vsx.org/extension/MaksimPeterburgskiy/duckdb-for-sqltools)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE.md)

A [SQLTools](https://marketplace.visualstudio.com/items?itemName=mtxr.sqltools) driver for [DuckDB](https://duckdb.org/), built on the official [DuckDB Node API](https://duckdb.org/docs/stable/clients/node_neo/overview).

[Install](#install) ·
[Features](#features) ·
[Connections](#connection-targets) ·
[Security](#duckdb-extensions-and-security) ·
[Troubleshooting](#troubleshooting) ·
[Report a Bug](#feedback-and-bug-reports) ·
[Development](#development)

</div>

---

## Install

Search for **DuckDB for SQLTools** in the Extensions view, install it from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=MaksimPeterburgskiy.duckdb-for-sqltools) or [Open VSX](https://open-vsx.org/extension/MaksimPeterburgskiy/duckdb-for-sqltools) (VSCodium, Cursor, and other forks), or install from a terminal:

```sh
code --install-extension MaksimPeterburgskiy.duckdb-for-sqltools
```

[SQLTools](https://marketplace.visualstudio.com/items?itemName=mtxr.sqltools) is installed automatically as a dependency. Then open the SQLTools sidebar, choose **Add New Connection**, and select **DuckDB**.

To install a specific build instead, download the VSIX from a [GitHub release](https://github.com/MaksimPeterburgskiy/duckdb-for-sqltools/releases/latest) and use **Extensions: Install from VSIX...**.

Use VS Code 1.87 or newer and install Node.js with npm on the machine running SQLTools. Node.js 22.18 or newer is recommended. On your first connection, accept SQLTools’ **Enable now** prompt and reload VS Code. You can also set `"sqltools.useNodeRuntime": true` in settings. Approve the prompt to install the matching native DuckDB package.

### Upgrading to v3

Keep your existing connections. Choose **Upgrade now** if SQLTools prompts you to update DuckDB. DuckDB 2 opens existing DuckDB 1.x files without converting them to the new format. **New files use DuckDB 2’s storage format by default** and older DuckDB versions cannot open them.

For list operations, use `lambda x: x + 1` in place of `x -> x + 1`. See [DuckDB’s 2.0 migration notes](https://duckdb.org/docs/2.0/operations_manual/migration) for other SQL changes.

## Features

### Connections
- Local file, in-memory, MotherDuck, and advanced URI connection modes
- Automatic, read-only, and read/write access modes
- Workspace-relative paths for database files, so connections move with the project
- Optional instance settings (`threads`, `memory_limit`, external-access and extension controls) and trusted initialization SQL

### Explorer
- Catalog-aware browsing of attached databases, schemas, tables, views, columns, constraints, indexes, sequences, types, functions, and macros
- Fully qualified previews, row counts, definitions, and INSERT snippets
- Correct handling of names with spaces, dots, quotes, Unicode, and SQL keywords

### Queries and results
- Multiple statements per run, with one SQLTools result grid per statement
- Lossless display of DuckDB integers, decimals, temporal values, blobs, and nested types
- Empty results keep their column headers; duplicate column names are deduplicated

### Autocomplete
- DuckDB keyword completion plus catalog-aware table and column completion
- Context-aware `sql_auto_complete()` suggestions using DuckDB's built-in `autocomplete` extension

The explorer uses `information_schema` for portable catalog data and DuckDB's metadata functions for everything the information schema does not expose: database access state, constraint expressions, indexes, sequences, macros, and user-defined types.

## Connection targets

The connection assistant offers four modes:

- **Local File** opens a `.duckdb` file. Files inside a VS Code workspace are stored as workspace-relative paths so the connection can move with the project.
- **In-Memory** opens a temporary `:memory:` database. In-memory connections are always writable and disappear when disconnected.
- **MotherDuck** opens `md:` or `md:<database>`. The default **Ask on connect** mode prompts for a MotherDuck service token each time it is needed. You can explicitly opt into storing it as plaintext.
- **Advanced URI** accepts any other DuckDB-supported database path or URI.

Existing connections that use `databaseFilePath` are migrated to the `database` setting when edited or saved.

### Access modes

- **Automatic** lets DuckDB select its normal access mode.
- **Read Only** permits queries and explorer reads but rejects writes.
- **Read/Write** opens the database for writes.

DuckDB allows either one process with read/write access or multiple read-only processes for a local database file. Close other read/write DuckDB processes if the connection reports a lock conflict. See [DuckDB concurrency](https://duckdb.org/docs/current/connect/concurrency).

Within one SQLTools process, DuckDB caches file-backed instances by path. Disconnect an existing profile before opening the same file with a different access mode or different advanced instance options; DuckDB rejects conflicting configurations rather than weakening the first profile's settings.

### MotherDuck credentials

The default **Ask on connect** mode keeps the token out of saved settings. The plaintext option is available for unattended connections, but stores the token in SQLTools user or workspace JSON. Use the token field. The connection assistant rejects a `motherduck_token` embedded in a URI or in `duckdbOptions` when saving a profile.

Create and manage tokens using the [MotherDuck authentication guide](https://motherduck.com/docs/key-tasks/authenticating-and-connecting-to-motherduck/).

### Advanced options

Advanced connection settings map to DuckDB instance options:

- `threads`
- `memory_limit`
- `temp_directory`
- `extension_directory`
- `enable_external_access`
- `autoinstall_known_extensions`
- `autoload_known_extensions`
- `allow_community_extensions`

`initializationSql` runs after the connection opens. Use it only for SQL you trust, such as required `SET`, `ATTACH`, `LOAD`, or `CREATE SECRET` statements. If initialization fails, the connection is closed and SQLTools reports the error.

## Value display

SQLTools results must be safe to pass through JSON. The driver uses the DuckDB Node API's JSON conversion instead of converting every `bigint` to a JavaScript `number`.

Large integers, decimals, temporal values, UUIDs, blobs, and bit strings are displayed as strings when a JavaScript number or object would lose information. Lists, arrays, and unnamed tuples appear as arrays, named structs appear as objects, maps use key/value entries, and unions retain their tag and value.

## DuckDB extensions and security

The driver never silently installs an extension or enables unsigned extensions. DuckDB may auto-install and auto-load known extensions unless you disable those behaviors in the advanced connection settings. Community extensions contain third-party code and run with the same permissions as VS Code's SQLTools process.

For connections that execute untrusted SQL, consider disabling extension auto-installation, extension auto-loading, community extensions, and external access. Disabling external access also blocks operations such as `ATTACH`, `COPY` to files, and file-reading table functions. Read the [DuckDB security guidance](https://duckdb.org/docs/current/operations_manual/securing_duckdb/overview) before choosing these restrictions.

## Current SQLTools limits

- SQLTools 0.28.6 retains the last result of a batch for export. To export an earlier result, run that statement separately.
- DuckDB 2 omits default values from its macro catalog. The driver reads candidate signatures from the query planner without executing the macro. If the signature cannot be verified, the driver reports an error to avoid silently dropping defaults.
- SQLTools does not expose a driver cancellation API, so DuckDB's interrupt method cannot be connected to a cancel button.
- SQLTools materializes the final result array. DuckDB can stream internally, but a large completed grid still consumes memory in the SQLTools process.
- SQLTools has explorer context values for constraints, types, and sequences, but its typed definition APIs are less complete than the table, view, function, and index APIs.

## Troubleshooting

- **Node runtime detection stalls:** set `sqltools.useNodeRuntime` to the absolute path of the Node executable on the SQLTools host, then reload the window.
- **A workspace folder is ambiguous:** give each workspace folder a unique name or edit the connection to use an absolute path.
- **The database is locked:** disconnect the process that has read/write access, or use Read Only when you only need to inspect the file.
- **A read-only connection rejects a statement:** explorer queries work in read-only mode, but DDL, DML, `ATTACH` without a compatible mode, and some extension operations require write access.
- **MotherDuck authentication fails:** reconnect and enter a current token, or edit the connection to replace its plaintext token. Do not add the token to the `md:` URI.
- **An extension or file function is blocked:** check `enable_external_access`, `autoinstall_known_extensions`, `autoload_known_extensions`, and `allow_community_extensions`. A restrictive setting must be changed by recreating the connection.
- **The native package does not load:** open the SQLTools output channel and [file an issue](https://github.com/MaksimPeterburgskiy/duckdb-for-sqltools/issues) with the reported operating system, architecture, Node version, SQLTools version, driver version, and full dependency-install error.

## Feedback and bug reports

Found a bug or have an idea? [Open an issue](https://github.com/MaksimPeterburgskiy/duckdb-for-sqltools/issues/new/choose) — there are templates for bug reports and feature requests. For bugs, please include your OS, VS Code version, SQLTools and driver versions, and any relevant output from the SQLTools channel in VS Code's Output panel (with tokens and other secrets removed).

## Development

This repository uses pnpm. See [GETTING_STARTED.md](GETTING_STARTED.md) for setup, testing, debugging, and packaging details.

```sh
corepack enable
pnpm install --frozen-lockfile
```

| Command | What it does |
| --- | --- |
| `pnpm typecheck` | Type-check with `tsc` |
| `pnpm test` | Run the unit tests |
| `pnpm test:integration` | Exercise real DuckDB databases through the native Node API |
| `pnpm compile` | Bundle the extension entry points |
| `pnpm package` | Build a VSIX |

CI builds and tests the native DuckDB integration on Ubuntu x64, Ubuntu arm64, Windows x64, and Apple Silicon before producing a VSIX artifact. Maintainers release through the manual GitHub Release workflow described in [GETTING_STARTED.md](GETTING_STARTED.md), which publishes the verified VSIX to GitHub Releases, the Visual Studio Marketplace, and Open VSX.

## License

[MIT](LICENSE.md)
