import type { DuckDBConnection } from '@duckdb/node-api';
import { qualifiedName, quoteIdentifier } from './sql';

// DuckDB renders catalog expressions with doubled quotes. Skip nested type
// arguments, calls, lists and structs when locating the next outer delimiter.
function expressionEnd(text: string, start: number): number {
  let depth = 0;
  let quote = '';
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) {
        if (text[i + 1] === quote) i++;
        else quote = '';
      }
    } else if (ch === '"' || ch === "'") quote = ch;
    else if ('([{'.includes(ch)) depth++;
    else if (depth === 0 && (ch === ',' || ch === ')')) return i;
    else if (')]}'.includes(ch)) depth--;
  }
  return text.length;
}

export interface MacroDefinition {
  database_name: string;
  schema_name: string;
  function_name: string;
  function_type: string;
  parameters: string[];
  parameter_types: (string | null)[];
  macro_definition: string;
}

// duckdb_functions() omits defaults. Planning a call with too many arguments
// exposes the signatures without running the macro. DuckDB 2 aborts an active
// transaction on a failed prepare, so collect the binder error as JSON instead.
async function candidateSignatures(connection: DuckDBConnection, name: string, macros: MacroDefinition[]) {
  const arity = Math.max(...macros.map(m => m.parameters.length)) + 1;
  const from = macros[0].function_type === 'table_macro' ? '* FROM ' : '';
  const query = `SELECT ${from}${name}(${Array(arity).fill('NULL').join(', ')})`;
  const reader = await connection.runAndReadAll(
    "SELECT system.main.json_serialize_plan(?::VARCHAR) ->> 'error_message' AS message",
    [query],
  );
  try {
    const message = reader.getRowObjectsJson()[0]?.message;
    const marker = '\nCandidate macros:\n\t';
    if (typeof message !== 'string' || !message.includes(marker)) return [];
    return message.slice(message.indexOf(marker) + marker.length).split('\n\t');
  } finally {
    reader.closeSync();
  }
}

function signature(macro: MacroDefinition, candidate: string): string | undefined {
  // DuckDB 2 quotes the macro name when it contains spaces or is a keyword.
  const name = candidate.startsWith('"') ? quoteIdentifier(macro.function_name) : macro.function_name;
  const prefix = name + '(';
  if (!candidate.startsWith(prefix)) return;
  let offset = prefix.length;
  const params: string[] = [];
  for (const [i, name] of macro.parameters.entries()) {
    const type = macro.parameter_types[i] ? ' ' + macro.parameter_types[i] : '';
    const expected = (i ? ', ' : '') + name + type;
    if (!candidate.startsWith(expected, offset)) return;
    offset += expected.length;
    const end = candidate.startsWith(' := ', offset) ? expressionEnd(candidate, offset + 4) : offset;
    params.push(quoteIdentifier(name) + type + candidate.slice(offset, end));
    offset = end;
  }
  if (candidate.slice(offset) !== ')') return;
  return `(${params.join(', ')})`;
}

export async function macroDefinition(connection: DuckDBConnection, macros: MacroDefinition[]): Promise<string> {
  const first = macros[0];
  const name = qualifiedName(first.database_name, first.schema_name, first.function_name);
  const candidates = await candidateSignatures(connection, name, macros);
  const definitions = macros.map((macro, i) => {
    const args = signature(macro, candidates[i] ?? '');
    if (!args || candidates.length !== macros.length) {
      throw new Error(`Could not verify parameter defaults for ${name}. DuckDB returned an unfamiliar signature.`);
    }
    const table = macro.function_type === 'table_macro' ? 'TABLE ' : '';
    return `${args} AS ${table}${macro.macro_definition}`;
  });
  const temp = first.database_name === 'temp' ? 'TEMP ' : '';
  return `CREATE ${temp}MACRO ${name}${definitions.join(',\n  ')};`;
}
