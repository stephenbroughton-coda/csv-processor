import { describe, expect, it } from 'vitest';

import { combineSources, sourceFormatProblem, type SourceFormat } from './sources';

const format: SourceFormat = {
  detectedDelimiter: ',',
  delimiter: ',',
  hasHeader: true,
  headers: ['name', 'email', 'age'],
};

describe('combineSources', () => {
  it('uses the first header row and appends the data rows of every file', () => {
    const combined = combineSources(
      [
        { name: 'a.csv', text: 'name,email\nAda,ada@x\n' },
        { name: 'b.csv', text: 'name,email\nGrace,grace@x\nLin,lin@x\n' },
      ],
      ',',
      true,
    );
    expect(combined).toEqual({
      headers: ['name', 'email'],
      dataRows: [
        ['Ada', 'ada@x'],
        ['Grace', 'grace@x'],
        ['Lin', 'lin@x'],
      ],
      rowCounts: [1, 2],
    });
  });

  it('keeps every row when there is no header', () => {
    const combined = combineSources(
      [
        { name: 'a.csv', text: 'a,b\n' },
        { name: 'b.csv', text: 'c,d\n' },
      ],
      ',',
      false,
    );
    expect(combined.headers).toEqual(['Column 1', 'Column 2']);
    expect(combined.dataRows).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });

  it('pads files to the widest one', () => {
    const combined = combineSources(
      [
        { name: 'a.csv', text: 'x\n1\n' },
        { name: 'b.csv', text: 'x,y\n2,3\n' },
      ],
      ',',
      true,
    );
    expect(combined.headers).toEqual(['x', 'Column 2']);
    expect(combined.dataRows).toEqual([
      ['1', ''],
      ['2', '3'],
    ]);
  });
});

describe('sourceFormatProblem', () => {
  it('accepts a file with the same format', () => {
    expect(
      sourceFormatProblem(format, {
        name: 'b.csv',
        text: 'name,email,age\nAda,ada@x,36\n',
      }),
    ).toBeNull();
  });

  it('rejects a different delimiter', () => {
    expect(
      sourceFormatProblem(format, {
        name: 'b.csv',
        text: 'name;email;age\nAda;ada@x;36\n',
      }),
    ).toBe(
      'b.csv uses semicolon delimiters, but the loaded file uses comma delimiters.',
    );
  });

  it('rejects a different number of columns', () => {
    expect(
      sourceFormatProblem(format, {
        name: 'b.csv',
        text: 'name,email\nAda,ada@x\n',
      }),
    ).toBe('b.csv has 2 columns, but the loaded file has 3.');
  });

  it('names the headers that differ', () => {
    expect(
      sourceFormatProblem(format, {
        name: 'b.csv',
        text: 'name,mail,years\nAda,ada@x,36\n',
      }),
    ).toBe(
      'b.csv has different headers: column 2 is "mail" instead of "email"; column 3 is "years" instead of "age".',
    );
  });

  it('ignores headers when the files have no header row', () => {
    expect(
      sourceFormatProblem(
        { ...format, hasHeader: false, headers: ['Column 1', 'Column 2', 'Column 3'] },
        { name: 'b.csv', text: 'Ada,ada@x,36\n' },
      ),
    ).toBeNull();
  });

  it('rejects an empty file', () => {
    expect(sourceFormatProblem(format, { name: 'b.csv', text: '\n' })).toBe(
      'b.csv is empty.',
    );
  });
});
