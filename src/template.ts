import type { SeparatorChoice, TemplateDraft } from './types';

const TOKEN = /\{\{\s*([^}]+?)\s*\}\}/g;

export function separatorText(choice: Exclude<SeparatorChoice, 'custom'>): string {
  switch (choice) {
    case 'newline':
      return '\n';
    case 'comma-newline':
      return ',\n';
    case 'none':
      return '';
  }
}

/** Turns `\n`, `\t`, and `\\` in a typed delimiter into a newline, tab, and backslash. */
export function decodeSeparator(raw: string): string {
  return raw.replace(/\\(n|t|\\)/g, (_match, code: string) => {
    if (code === 'n') return '\n';
    if (code === 't') return '\t';
    return '\\';
  });
}

export function resolveSeparator(choice: SeparatorChoice, customSeparator: string): string {
  if (choice === 'custom') return decodeSeparator(customSeparator);
  return separatorText(choice);
}

export function quoteSqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

export function quoteIdent(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

/** Column names used by the row template's placeholders, in order of first use. */
export function rowTemplateColumns(rowTemplate: string, headers: string[]): string[] {
  const known = new Set(headers);
  const found = new Set<string>();
  for (const match of rowTemplate.matchAll(TOKEN)) {
    const token = match[1].trim();
    const name = (token.startsWith('sql:') ? token.slice(4) : token).trim();
    if (known.has(name)) found.add(name);
  }
  return [...found];
}

export function columnsMissingFromRowTemplate(
  rowTemplate: string,
  headers: string[],
): string[] {
  const used = new Set(rowTemplateColumns(rowTemplate, headers));
  return [...new Set(headers.filter((header) => !used.has(header)))];
}

type Scope = {
  headers: string[];
  columnList: string[];
  values?: string[];
  index?: number;
  rowsText?: string;
};

function substitute(template: string, scope: Scope, unknown: Set<string>): string {
  return template.replace(TOKEN, (match, raw: string) => {
    const token = raw.trim();
    if (token === 'rows') {
      if (scope.rowsText === undefined) {
        unknown.add('rows');
        return match;
      }
      return scope.rowsText;
    }
    if (token === '$columns') {
      return scope.columnList.map(quoteIdent).join(', ');
    }
    if (token === '$index' || token === '$index0') {
      if (scope.index === undefined) {
        unknown.add(token);
        return match;
      }
      return token === '$index' ? String(scope.index + 1) : String(scope.index);
    }

    const asSql = token.startsWith('sql:');
    const name = (asSql ? token.slice(4) : token).trim();
    if (!scope.values) {
      unknown.add(name || token);
      return match;
    }
    const columnIndex = scope.headers.indexOf(name);
    if (columnIndex === -1) {
      unknown.add(name || token);
      return match;
    }
    const value = scope.values[columnIndex] ?? '';
    return asSql ? quoteSqlString(value) : value;
  });
}

export function renderTemplate(options: {
  wrapper: string;
  rowTemplate: string;
  separator: string;
  headers: string[];
  rows: string[][];
  columnsInRowTemplateOrder?: boolean;
}): { text: string; unknown: string[] } {
  if (options.wrapper.trim() === '' && options.rowTemplate.trim() === '') {
    return { text: '', unknown: [] };
  }

  const columnList = options.columnsInRowTemplateOrder
    ? rowTemplateColumns(options.rowTemplate, options.headers)
    : options.headers;
  const unknown = new Set<string>();
  const renderedRows = options.rows.map((values, index) =>
    substitute(
      options.rowTemplate,
      { headers: options.headers, columnList, values, index },
      unknown,
    ),
  );
  const rowsText = renderedRows.join(options.separator);
  const text =
    options.wrapper.trim() === ''
      ? rowsText
      : substitute(
          options.wrapper,
          { headers: options.headers, columnList, rowsText },
          unknown,
        );
  return { text, unknown: [...unknown].sort() };
}

export function wrapperMissingRows(wrapper: string): boolean {
  return wrapper.trim() !== '' && !/\{\{\s*rows\s*\}\}/.test(wrapper);
}

function valuePlaceholders(headers: string[]): string {
  if (headers.length === 0) return '';
  return headers.map((header) => `{{sql:${header}}}`).join(', ');
}

export function postgresMultiRowInsert(headers: string[]): TemplateDraft {
  return {
    wrapper: 'INSERT INTO table_name ({{$columns}})\nVALUES\n{{rows}};',
    rowTemplate: `(${valuePlaceholders(headers)})`,
    separator: 'comma-newline',
    customSeparator: '',
  };
}

export function postgresPerRowInsert(headers: string[]): TemplateDraft {
  return {
    wrapper: '',
    rowTemplate: `INSERT INTO table_name ({{$columns}}) VALUES (${valuePlaceholders(headers)});`,
    separator: 'newline',
    customSeparator: '',
  };
}
