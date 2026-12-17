import { describe, expect, it } from 'vitest';

import {
  addAllSourceColumns,
  addMappedColumn,
  addSourceColumn,
  addUuidColumn,
  applyTransform,
  applyValueMap,
  columnsFromHeaders,
  moveColumnTo,
  parseMappingText,
  reconcileColumns,
  validateColumns,
} from './columns';
import type { ColumnSpec, IdFactory } from './types';

function ids(): IdFactory {
  let id = 0;
  let uuid = 0;
  return {
    createId: () => `col-${(id += 1)}`,
    createUuid: () => `uuid-${(uuid += 1)}`,
  };
}

function names(columns: ColumnSpec[]): string[] {
  return columns.map((column) =>
    column.kind === 'source' ? column.sourceName : column.kind,
  );
}

describe('columnsFromHeaders', () => {
  it('suffixes duplicate header names', () => {
    const columns = columnsFromHeaders(['Email', 'Email'], ids());
    expect(columns.map((column) => column.outputName)).toEqual([
      'Email',
      'Email_2',
    ]);
  });
});

describe('reconcileColumns', () => {
  it('keeps a rename and follows a header the user has not renamed', () => {
    const factory = ids();
    const original = columnsFromHeaders(['Email', 'Code'], factory).map((column) =>
      column.kind === 'source' && column.sourceName === 'Email'
        ? { ...column, outputName: 'email_address' }
        : column,
    );
    const next = reconcileColumns(original, ['Email address', 'Code'], 0, factory);
    expect(next.map((column) => column.outputName)).toEqual([
      'email_address',
      'Code',
    ]);
    expect(names(next)).toEqual(['Email address', 'Code']);
  });

  it('keeps column order and drops a mapped column whose source disappeared', () => {
    const factory = ids();
    let columns = columnsFromHeaders(['A', 'B'], factory);
    columns = moveColumnTo(columns, 1, 0);
    columns = addMappedColumn(columns, 1, 'B', undefined, factory);
    const next = reconcileColumns(columns, ['A'], 0, factory);
    expect(names(next)).toEqual(['A']);
  });

  it('does not list a source column the user has not chosen', () => {
    const factory = ids();
    const original = columnsFromHeaders(['A', 'B'], factory).filter(
      (column) => column.kind === 'source' && column.sourceName === 'B',
    );
    const next = reconcileColumns(original, ['A', 'B', 'C'], 0, factory);
    expect(names(next)).toEqual(['B']);
    expect(reconcileColumns([], ['A', 'B'], 0, factory)).toEqual([]);
  });

  it('assigns new uuids when the file is read again', () => {
    const factory = ids();
    const original = addUuidColumn(columnsFromHeaders(['A'], factory), 2, factory);
    const first = original.find((column) => column.kind === 'uuid');
    const next = reconcileColumns(original, ['A'], 2, factory);
    const second = next.find((column) => column.kind === 'uuid');
    expect(first?.kind).toBe('uuid');
    expect(second?.kind).toBe('uuid');
    if (first?.kind !== 'uuid' || second?.kind !== 'uuid') return;
    expect(second.values).toEqual(['uuid-3', 'uuid-4']);
    expect(second.values).not.toEqual(first.values);
  });
});

describe('addSourceColumn', () => {
  it('lists a source column once, with a unique output name', () => {
    const factory = ids();
    let columns = addUuidColumn([], 0, factory);
    columns = columns.map((column) => ({ ...column, outputName: 'Email' }));
    columns = addSourceColumn(columns, ['Code', 'Email'], 1, factory);
    columns = addSourceColumn(columns, ['Code', 'Email'], 1, factory);
    expect(columns.map((column) => column.outputName)).toEqual([
      'Email',
      'Email_2',
    ]);
    expect(names(columns)).toEqual(['uuid', 'Email']);
  });

  it('adds every unlisted source column in file order', () => {
    const factory = ids();
    const columns = addAllSourceColumns(
      addSourceColumn([], ['A', '', 'C'], 2, factory),
      ['A', '', 'C'],
      factory,
    );
    expect(names(columns)).toEqual(['C', 'A', 'Column 2']);
  });
});

describe('applyTransform', () => {
  it('reorders, renames, maps values, and fills generated columns', () => {
    const columns: ColumnSpec[] = [
      {
        id: 'uuid',
        kind: 'uuid',
        outputName: 'id',
        included: true,
        values: ['u1', 'u2', 'u3'],
      },
      {
        id: 'code',
        kind: 'source',
        sourceIndex: 0,
        sourceName: 'code',
        outputName: 'code',
        included: false,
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
          { from: '3', to: 'C' },
        ],
        unmapped: 'keep',
        fallback: '',
      },
      {
        id: 'status',
        kind: 'constant',
        outputName: 'status',
        included: true,
        value: 'open',
      },
    ];

    expect(
      applyTransform([['1'], ['2'], ['9']], columns),
    ).toEqual({
      headers: ['id', 'label', 'status'],
      rows: [
        ['u1', 'A', 'open'],
        ['u2', 'B', 'open'],
        ['u3', '9', 'open'],
      ],
    });
  });

  it('applies blank and fallback rules for values that are not listed', () => {
    expect(applyValueMap(' 1 ', [{ from: '1', to: 'A' }], 'keep', '')).toBe('A');
    expect(applyValueMap(' 9 ', [], 'keep', '')).toBe(' 9 ');
    expect(applyValueMap('9', [], 'blank', '')).toBe('');
    expect(applyValueMap('9', [], 'fallback', 'other')).toBe('other');
    expect(
      applyValueMap('1', [{ from: '', to: '' }, { from: '1', to: '' }], 'keep', ''),
    ).toBe('');
  });
});

describe('combined column mapping', () => {
  it('matches a row on every source column', () => {
    const columns: ColumnSpec[] = [
      {
        id: 'label',
        kind: 'mapped',
        sourceIndexes: [0, 1],
        outputName: 'label',
        included: true,
        mappings: [
          { from: 'US | 1', to: 'A' },
          { from: 'GB | 2', to: 'B' },
        ],
        unmapped: 'keep',
        fallback: '',
      },
    ];
    expect(
      applyTransform(
        [
          ['US', '1'],
          ['GB', '2'],
          ['US', '9'],
        ],
        columns,
      ),
    ).toEqual({
      headers: ['label'],
      rows: [['A'], ['B'], ['US | 9']],
    });
  });
});

describe('parseMappingText', () => {
  it('reads arrow mappings and reports a line that is not a pair', () => {
    expect(parseMappingText('1 -> A\n2→B\n\nnope\n')).toEqual({
      mappings: [
        { from: '1', to: 'A' },
        { from: '2', to: 'B' },
      ],
      errors: ['Line 4 should look like "1 -> A".'],
    });
  });
});

describe('validateColumns', () => {
  it('reports duplicate output names and duplicate map keys', () => {
    const columns: ColumnSpec[] = [
      {
        id: 'source',
        kind: 'source',
        sourceIndex: 0,
        sourceName: 'Email',
        outputName: 'value',
        included: true,
      },
      {
        id: 'constant',
        kind: 'constant',
        outputName: 'value',
        included: true,
        value: 'x',
      },
      {
        id: 'mapped',
        kind: 'mapped',
        sourceIndexes: [0],
        outputName: 'label',
        included: true,
        mappings: [
          { from: '1', to: 'A' },
          { from: '1', to: 'B' },
        ],
        unmapped: 'keep',
        fallback: '',
      },
    ];
    const result = validateColumns(columns, 1);
    expect(result.errors).toContain('"value" is used by more than one column.');
    expect(result.warnings[0]).toContain('maps "1" more than once');
  });
});

describe('split columns', () => {
  it('gives the earlier rows the first fixed value', () => {
    const columns: ColumnSpec[] = [
      {
        id: 'cohort',
        kind: 'split',
        outputName: 'cohort',
        included: true,
        percent: 80,
        mode: 'fixed',
        groupColumnId: '',
        firstValue: 'D1',
        secondValue: 'D2',
        sourceColumnId: '',
        firstMappings: [],
        secondMappings: [],
        unmapped: 'keep',
        fallback: '',
      },
    ];
    const rows = applyTransform(Array.from({ length: 10 }, () => []), columns).rows;
    expect(rows.map((row) => row[0])).toEqual([
      'D1',
      'D1',
      'D1',
      'D1',
      'D1',
      'D1',
      'D1',
      'D1',
      'D2',
      'D2',
    ]);
  });

  it('rounds a short group to the nearest count and gives a tie to the first value', () => {
    const split = (percent: number, length: number): string[] => {
      const columns: ColumnSpec[] = [
        {
          id: 'cohort',
          kind: 'split',
          outputName: 'cohort',
          included: true,
          percent,
          mode: 'fixed',
          groupColumnId: '',
          firstValue: 'D1',
          secondValue: 'D2',
          sourceColumnId: '',
          firstMappings: [],
          secondMappings: [],
          unmapped: 'keep',
          fallback: '',
        },
      ];
      return applyTransform(
        Array.from({ length }, () => []),
        columns,
      ).rows.map((row) => row[0] ?? '');
    };
    expect(split(80, 7).filter((value) => value === 'D1')).toHaveLength(6);
    expect(split(50, 3)).toEqual(['D1', 'D1', 'D2']);
    expect(split(20, 1)).toEqual(['D2']);
  });

  it('counts the share inside each value, in file order, even when that column is excluded', () => {
    const columns: ColumnSpec[] = [
      {
        id: 'label',
        kind: 'mapped',
        sourceIndexes: [0],
        outputName: 'label',
        included: false,
        mappings: [
          { from: 'A', to: '1' },
          { from: 'B', to: '2' },
          { from: 'C', to: '2' },
        ],
        unmapped: 'keep',
        fallback: '',
      },
      {
        id: 'cohort',
        kind: 'split',
        outputName: 'cohort',
        included: true,
        percent: 80,
        mode: 'fixed',
        groupColumnId: 'label',
        firstValue: 'D1',
        secondValue: 'D2',
        sourceColumnId: '',
        firstMappings: [],
        secondMappings: [],
        unmapped: 'keep',
        fallback: '',
      },
    ];
    expect(
      applyTransform(
        [['A'], ['A'], ['A'], ['A'], ['A'], ['B'], ['B'], ['B'], ['B'], ['B']],
        columns,
      ).rows.map((row) => row[0]),
    ).toEqual(['D1', 'D1', 'D1', 'D1', 'D2', 'D1', 'D1', 'D1', 'D1', 'D2']);
  });

  it('uses two mappings of a column and splits each of its values', () => {
    const columns: ColumnSpec[] = [
      {
        id: 'code',
        kind: 'source',
        sourceIndex: 0,
        sourceName: 'code',
        outputName: 'code',
        included: false,
      },
      {
        id: 'label',
        kind: 'mapped',
        sourceIndexes: [0],
        outputName: 'label',
        included: false,
        mappings: [
          { from: 'A', to: '1' },
          { from: 'B', to: '2' },
          { from: 'C', to: '2' },
        ],
        unmapped: 'keep',
        fallback: '',
      },
      {
        id: 'cohort',
        kind: 'split',
        outputName: 'cohort',
        included: true,
        percent: 80,
        mode: 'mapped',
        groupColumnId: '',
        firstValue: '',
        secondValue: '',
        sourceColumnId: 'label',
        firstMappings: [
          { from: '1', to: 'gold' },
          { from: '2', to: 'silver' },
        ],
        secondMappings: [
          { from: '1', to: 'gold-alt' },
          { from: '2', to: 'silver-alt' },
        ],
        unmapped: 'keep',
        fallback: '',
      },
    ];
    expect(
      applyTransform(
        [['A'], ['A'], ['A'], ['A'], ['A'], ['B'], ['C']],
        columns,
      ).rows.map((row) => row[0]),
    ).toEqual(['gold', 'gold', 'gold', 'gold', 'gold-alt', 'silver', 'silver']);
  });

  it('rejects a split that follows itself', () => {
    const result = validateColumns(
      [
        {
          id: 'cohort',
          kind: 'split',
          outputName: 'cohort',
          included: true,
          percent: 80,
          mode: 'mapped',
          groupColumnId: '',
          firstValue: '',
          secondValue: '',
          sourceColumnId: 'cohort',
          firstMappings: [],
          secondMappings: [],
          unmapped: 'keep',
          fallback: '',
        },
      ],
      0,
    );
    expect(result.errors[0]).toContain('follows itself');
  });
});

describe('moveColumnTo', () => {
  it('leaves the list alone when the position does not change', () => {
    const columns = columnsFromHeaders(['A', 'B'], ids());
    expect(moveColumnTo(columns, 0, 0)).toBe(columns);
    expect(moveColumnTo(columns, 0, -3)).toBe(columns);
  });

  it('pushes the columns at and after the target down', () => {
    const columns = columnsFromHeaders(['A', 'B', 'C', 'D'], ids());
    expect(names(moveColumnTo(columns, 3, 1))).toEqual(['A', 'D', 'B', 'C']);
  });

  it('moves a column later in the list', () => {
    const columns = columnsFromHeaders(['A', 'B', 'C', 'D'], ids());
    expect(names(moveColumnTo(columns, 0, 2))).toEqual(['B', 'C', 'A', 'D']);
  });

  it('moves a column past the end to the last position', () => {
    const columns = columnsFromHeaders(['A', 'B', 'C'], ids());
    expect(names(moveColumnTo(columns, 0, 10))).toEqual(['B', 'C', 'A']);
  });
});
