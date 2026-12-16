import { describe, expect, it } from 'vitest';

import { applyTransform } from './columns';
import {
  columnsMissingFromRowTemplate,
  decodeSeparator,
  postgresMultiRowInsert,
  postgresPerRowInsert,
  quoteIdent,
  quoteSqlString,
  renderTemplate,
  resolveSeparator,
  rowTemplateColumns,
  separatorText,
  wrapperMissingRows,
} from './template';
import type { ColumnSpec } from './types';

describe('sql quoting', () => {
  it('escapes string literals and identifiers', () => {
    expect(quoteSqlString("O'Brien")).toBe("'O''Brien'");
    expect(quoteIdent('a"b')).toBe('"a""b"');
  });
});

describe('renderTemplate', () => {
  it('builds one multi-row insert from the transformed columns', () => {
    const columns: ColumnSpec[] = [
      {
        id: 'code',
        kind: 'source',
        sourceIndex: 0,
        sourceName: 'code',
        outputName: 'code',
        included: true,
      },
      {
        id: 'label',
        kind: 'mapped',
        sourceIndexes: [0],
        outputName: 'label',
        included: true,
        mappings: [
          { from: '1', to: 'A' },
          { from: '2', to: 'B' },
        ],
        unmapped: 'fallback',
        fallback: 'C',
      },
    ];
    const transformed = applyTransform([['1'], ['9']], columns);
    const draft = postgresMultiRowInsert(transformed.headers);
    const rendered = renderTemplate({
      wrapper: draft.wrapper,
      rowTemplate: draft.rowTemplate,
      separator: resolveSeparator(draft.separator, draft.customSeparator),
      headers: transformed.headers,
      rows: transformed.rows,
    });

    expect(rendered.unknown).toEqual([]);
    expect(rendered.text).toBe(
      `INSERT INTO table_name ("code", "label")
VALUES
('1', 'A'),
('9', 'C');`,
    );
  });

  it('writes one statement per row and leaves unknown columns in place', () => {
    const draft = postgresPerRowInsert(['id']);
    const rendered = renderTemplate({
      wrapper: draft.wrapper,
      rowTemplate: `${draft.rowTemplate} {{missing}} {{$index}}`,
      separator: resolveSeparator(draft.separator, draft.customSeparator),
      headers: ['id'],
      rows: [['u1'], ['u2']],
    });

    expect(rendered.unknown).toEqual(['missing']);
    expect(rendered.text).toBe(
      `INSERT INTO table_name ("id") VALUES ('u1'); {{missing}} 1
INSERT INTO table_name ("id") VALUES ('u2'); {{missing}} 2`,
    );
  });

  it('returns nothing until a template is written', () => {
    expect(
      renderTemplate({
        wrapper: '  ',
        rowTemplate: '',
        separator: '\n',
        headers: ['a'],
        rows: [['1'], ['2']],
      }),
    ).toEqual({ text: '', unknown: [] });
  });

  it('places a custom delimiter only between rows', () => {
    const rendered = renderTemplate({
      wrapper: 'BEGIN\n{{rows}}\nEND',
      rowTemplate: '{{code}}',
      separator: resolveSeparator('custom', ' | '),
      headers: ['code'],
      rows: [['a'], ['b'], ['c']],
    });

    expect(rendered.unknown).toEqual([]);
    expect(rendered.text).toBe('BEGIN\na | b | c\nEND');
    expect(rendered.text.startsWith(' | ')).toBe(false);
    expect(rendered.text.endsWith(' | ')).toBe(false);
  });

  it('decodes newline and tab escapes in a custom delimiter', () => {
    expect(decodeSeparator('\\n')).toBe('\n');
    expect(decodeSeparator(',\\n')).toBe(',\n');
    expect(decodeSeparator('\\t')).toBe('\t');
    expect(decodeSeparator('\\\\n')).toBe('\\n');
    expect(resolveSeparator('custom', ',\\n')).toBe(',\n');
    expect(resolveSeparator('newline', 'ignored')).toBe('\n');
    expect(separatorText('none')).toBe('');
  });

  it('lists $columns in row template order when asked', () => {
    const options = {
      wrapper: 'INSERT INTO t ({{$columns}}) VALUES\n{{rows}};',
      rowTemplate: '({{sql:b}}, {{a}}, {{sql:b}}, {{$index}})',
      separator: '\n',
      headers: ['a', 'b', 'c'],
      rows: [['1', '2', '3']],
    };

    expect(renderTemplate(options).text).toBe(
      `INSERT INTO t ("a", "b", "c") VALUES\n('2', 1, '2', 1);`,
    );
    expect(
      renderTemplate({ ...options, columnsInRowTemplateOrder: true }).text,
    ).toBe(`INSERT INTO t ("b", "a") VALUES\n('2', 1, '2', 1);`);
    expect(rowTemplateColumns(options.rowTemplate, options.headers)).toEqual([
      'b',
      'a',
    ]);
    expect(
      columnsMissingFromRowTemplate(options.rowTemplate, options.headers),
    ).toEqual(['c']);
  });

  it('notices a wrapper that never places the rows', () => {
    expect(wrapperMissingRows('INSERT INTO table_name DEFAULT VALUES;')).toBe(
      true,
    );
    expect(wrapperMissingRows('{{ rows }}')).toBe(false);
    expect(wrapperMissingRows('')).toBe(false);
  });
});
