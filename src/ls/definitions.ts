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

// In 1.5, information_schema.is_generated is always NULL and column_default
// conflates generated expressions with writable defaults. Only the canonical
// CREATE TABLE distinguishes them. Match the clause outside quotes and types.
export function generatedColumns(ddl: string): Set<string> {
  const generated = new Set<string>();
  if (!ddl.includes(' GENERATED ALWAYS AS(')) return generated;
  const tokens = /"(?:""|[^"])*"|'(?:''|[^'])*'|[(),]| GENERATED ALWAYS AS\(|[^\s"',()]+/g;
  let depth = 0;
  let column = '';
  for (const [token] of ddl.matchAll(tokens)) {
    if (token === '(') depth++;
    else if (token === ')') depth--;
    else if (token === ' GENERATED ALWAYS AS(') {
      if (depth === 1) generated.add(column);
      depth++;
    } else if (depth === 1) {
      if (token === ',') column = '';
      else if (!column) column = token.startsWith('"') ? token.slice(1, -1).replace(/""/g, '"') : token;
    }
  }
  return generated;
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

// duckdb_functions() omits defaults. The 1.5 binder's FormatMacroFunction
// includes them in overload candidates. Prepare an impossible arity without
// executing the macro, then verify each name and type against the catalog.
async function candidateSignatures(connection: DuckDBConnection, name: string, macros: MacroDefinition[]) {
  const arity = Math.max(...macros.map(m => m.parameters.length)) + 1;
  const from = macros[0].function_type === 'table_macro' ? '* FROM ' : '';
  try {
    const statement = await connection.prepare(`EXPLAIN SELECT ${from}${name}(${Array(arity).fill('NULL').join(', ')})`);
    statement.destroySync();
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    const message: string = error.message.startsWith('{')
      ? JSON.parse(error.message).exception_message
      : error.message;
    const marker = '\nCandidate macros:\n\t';
    const index = message.indexOf(marker);
    if (index < 0) throw error;
    return message.slice(index + marker.length).split(/\n\nLINE \d+:/)[0].split('\n\t');
  }
  return [];
}

function signature(macro: MacroDefinition, candidate: string): string | undefined {
  const prefix = macro.function_name + '(';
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
