import { describe, expect, it } from 'vitest';

import {
  detectDelimiter,
  delimiterLabel,
  parseCsv,
  resolveOutputDelimiter,
  serializeCsv,
  splitTable,
} from './csv';

describe('parseCsv', () => {
  it('parses quoted commas, escaped quotes, and newlines inside fields', () => {
    const text = 'name,note\r\nAda,"say ""hi"", friend"\r\nGrace,"line one\nline two"\r\n';
    expect(parseCsv(text, ',')).toEqual([
      ['name', 'note'],
      ['Ada', 'say "hi", friend'],
      ['Grace', 'line one\nline two'],
    ]);
  });

  it('strips a leading byte order mark and ignores a trailing newline', () => {
    expect(parseCsv('\uFEFFa,b\n1,2\n', ',')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('returns no rows for an empty file', () => {
    expect(parseCsv('  \n\t', ',')).toEqual([]);
  });
});

describe('detectDelimiter', () => {
  it('chooses a consistent semicolon over commas used as decimal marks', () => {
    const text = 'name;amount\nAlice;1,00\nBob;2,50\n';
    expect(detectDelimiter(text)).toBe(';');
  });

  it('detects tabs', () => {
    expect(detectDelimiter('a\tb\tc\n1\t2\t3\n')).toBe('\t');
  });

  it('keeps comma when the file is a single column', () => {
    expect(detectDelimiter('hello\nworld\n')).toBe(',');
  });
});

describe('splitTable', () => {
  it('uses the first row as headers and pads short rows', () => {
    expect(splitTable([['Email', ''], ['a@b.c']], true)).toEqual({
      headers: ['Email', 'Column 2'],
      dataRows: [['a@b.c', '']],
    });
  });

  it('numbers columns when there is no header row', () => {
    expect(splitTable([['a', 'b'], ['c', 'd']], false)).toEqual({
      headers: ['Column 1', 'Column 2'],
      dataRows: [
        ['a', 'b'],
        ['c', 'd'],
      ],
    });
  });
});

describe('serializeCsv', () => {
  it('round-trips fields that need quotes', () => {
    const headers = ['name', 'note'];
    const rows = [['Ada', 'say "hi", friend']];
    const csv = serializeCsv(headers, rows, ',');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(parseCsv(csv, ',')).toEqual([headers, ...rows]);
  });

  it('names delimiters for the summary', () => {
    expect(delimiterLabel('\t')).toBe('tab');
  });
});

describe('resolveOutputDelimiter', () => {
  it('keeps the source delimiter when the choice is source', () => {
    expect(resolveOutputDelimiter('source', ';')).toBe(';');
  });

  it('uses the chosen delimiter instead of the source delimiter', () => {
    expect(resolveOutputDelimiter('tab', ',')).toBe('\t');
  });
});
