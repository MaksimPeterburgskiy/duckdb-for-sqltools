import type { DuckDBResultReader } from '@duckdb/node-api';

type NodeApi = typeof import('@duckdb/node-api');

function uniqueNames(names: string[]): string[] {
  // Reserve explicit aliases before assigning :1, :2, ... to repeated names.
  const reserved = new Set(names);
  const counts = new Map<string, number>();
  return names.map(name => {
    let suffix = counts.get(name) ?? 0;
    while (suffix > 0 && reserved.has(`${name}:${suffix}`)) suffix++;
    counts.set(name, suffix + 1);
    return suffix === 0 ? name : `${name}:${suffix}`;
  });
}

export function readResults(reader: DuckDBResultReader, api: NodeApi) {
  const cols = uniqueNames(reader.columnNames());
  const nativeNames = reader.deduplicatedColumnNames();
  // The native object converter overwrites colliding keys and assigns __proto__
  // through the inherited setter. Only materialize positional rows in those cases.
  const positional = cols.some((name, i) => name !== nativeNames[i] || name === '__proto__');
  const rows = positional
    ? reader.getRowsJson().map(row => Object.fromEntries(cols.map((name, i) => [name, row[i]])))
    : reader.getRowObjectsJson();

  const affected = reader.rowsChanged;
  const message = reader.returnType === api.ResultReturnType.CHANGED_ROWS
    ? `Query executed successfully; ${affected} row${affected === 1 ? '' : 's'} changed.`
    : rows.length
      ? `Successfully returned ${rows.length} row${rows.length === 1 ? '' : 's'}.`
      : 'Query executed successfully; no rows returned.';
  return { cols, results: rows, messages: [message] };
}
