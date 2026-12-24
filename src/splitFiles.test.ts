import { describe, expect, it } from 'vitest';

import {
  groupValuesForSplit,
  restoreFileSplit,
  splitTransformedFile,
} from './splitFiles';
import { buildZip } from './zip';

describe('splitTransformedFile', () => {
  it('groups rows by exact values and keeps first-seen order', () => {
    const groups = splitTransformedFile({
      baseName: 'orders',
      headers: ['region', 'amount'],
      rows: [
        ['West', '10'],
        ['East', '20'],
        ['West', '30'],
      ],
      groupValues: ['West', 'East', 'West'],
      keepColumn: true,
      outputColumnName: 'region',
    });

    expect(groups.map((group) => group.value)).toEqual(['West', 'East']);
    expect(groups[0]?.rows).toEqual([
      ['West', '10'],
      ['West', '30'],
    ]);
    expect(groups[1]?.rows).toEqual([['East', '20']]);
    expect(groups[0]?.headers).toEqual(['region', 'amount']);
    expect(groups[0]?.filename).toBe('orders.transformed.West.csv');
    expect(groups[1]?.filename).toBe('orders.transformed.East.csv');
  });

  it('treats values that differ only by case as separate groups', () => {
    const groups = splitTransformedFile({
      baseName: 'orders',
      headers: ['region'],
      rows: [['West'], ['west']],
      groupValues: ['West', 'west'],
      keepColumn: true,
      outputColumnName: 'region',
    });

    expect(groups.map((group) => group.value)).toEqual(['West', 'west']);
    expect(groups.map((group) => group.filename)).toEqual([
      'orders.transformed.West.csv',
      'orders.transformed.west.csv',
    ]);
  });

  it('puts blank values in their own group named blank', () => {
    const groups = splitTransformedFile({
      baseName: 'orders',
      headers: ['region', 'amount'],
      rows: [
        ['West', '10'],
        ['', '20'],
        ['West', '30'],
      ],
      groupValues: ['West', '', 'West'],
      keepColumn: true,
      outputColumnName: 'region',
    });

    expect(groups.map((group) => group.value)).toEqual(['West', '']);
    expect(groups[1]?.rowCount).toBe(1);
    expect(groups[1]?.filename).toBe('orders.transformed.blank.csv');
    expect(groups[1]?.rows).toEqual([['', '20']]);
  });

  it('drops the split column from each file when keepColumn is false', () => {
    const groups = splitTransformedFile({
      baseName: 'orders',
      headers: ['region', 'amount'],
      rows: [
        ['West', '10'],
        ['East', '20'],
      ],
      groupValues: ['West', 'East'],
      keepColumn: false,
      outputColumnName: 'region',
    });

    expect(groups[0]?.headers).toEqual(['amount']);
    expect(groups[0]?.rows).toEqual([['10']]);
    expect(groups[1]?.headers).toEqual(['amount']);
    expect(groups[1]?.rows).toEqual([['20']]);
  });

  it('replaces filename characters that are unsafe', () => {
    const groups = splitTransformedFile({
      baseName: 'orders',
      headers: ['path'],
      rows: [['a/b:c']],
      groupValues: ['a/b:c'],
      keepColumn: true,
      outputColumnName: 'path',
    });

    expect(groups[0]?.filename).toBe('orders.transformed.a_b_c.csv');
  });

  it('adds a numeric suffix when cleaned filenames collide', () => {
    const groups = splitTransformedFile({
      baseName: 'orders',
      headers: ['region'],
      rows: [['West'], ['West.']],
      groupValues: ['West', 'West.'],
      keepColumn: true,
      outputColumnName: 'region',
    });

    expect(groups.map((group) => group.filename)).toEqual([
      'orders.transformed.West.csv',
      'orders.transformed.West_2.csv',
    ]);
  });
});

describe('groupValuesForSplit', () => {
  it('reads grouping values from a source column', () => {
    const result = groupValuesForSplit({
      choice: { kind: 'source', columnName: 'region', keepColumn: true },
      sourceHeaders: ['region', 'amount'],
      sourceRows: [
        ['West', '10'],
        ['East', '20'],
      ],
      outputHeaders: ['amount'],
      outputRows: [['10'], ['20']],
    });

    expect(result).toEqual({
      values: ['West', 'East'],
      outputColumnName: null,
      canKeepColumn: false,
    });
  });

  it('reads grouping values from a transformed output column', () => {
    const result = groupValuesForSplit({
      choice: { kind: 'output', columnName: 'label', keepColumn: false },
      sourceHeaders: ['code'],
      sourceRows: [['1'], ['2']],
      outputHeaders: ['label'],
      outputRows: [['A'], ['B']],
    });

    expect(result).toEqual({
      values: ['A', 'B'],
      outputColumnName: 'label',
      canKeepColumn: true,
    });
  });

  it('warns when a saved split column is missing', () => {
    const result = restoreFileSplit(
      { kind: 'output', columnName: 'label', keepColumn: true },
      ['code'],
      ['code'],
    );
    expect(result.choice).toBeNull();
    expect(result.warning).toContain('label');
  });
});

describe('buildZip', () => {
  it('stores each named file so the bytes can be read back', () => {
    const zip = buildZip([
      { name: 'orders.transformed.West.csv', contents: 'region,amount\nWest,10\n' },
      { name: 'orders.transformed.East.csv', contents: 'region,amount\nEast,20\n' },
    ]);

    expect(readStoredZip(zip)).toEqual([
      { name: 'orders.transformed.West.csv', contents: 'region,amount\nWest,10\n' },
      { name: 'orders.transformed.East.csv', contents: 'region,amount\nEast,20\n' },
    ]);
  });
});

function readStoredZip(
  zip: Uint8Array,
): { name: string; contents: string }[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const decoder = new TextDecoder();
  const files: { name: string; contents: string }[] = [];
  let offset = 0;
  while (offset + 4 <= zip.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    if (method !== 0) throw new Error('expected stored zip entries');
    files.push({
      name: decoder.decode(zip.subarray(nameStart, nameStart + nameLength)),
      contents: decoder.decode(zip.subarray(dataStart, dataStart + compressedSize)),
    });
    offset = dataStart + compressedSize;
  }
  return files;
}
