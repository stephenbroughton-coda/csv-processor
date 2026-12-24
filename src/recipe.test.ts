import { describe, expect, it } from 'vitest';

import { applyRecipe, parseRecipe, toRecipe } from './recipe';
import type { ColumnSpec, TemplateDraft } from './types';

const template: TemplateDraft = {
  wrapper: 'INSERT INTO table_name ({{$columns}})\nVALUES\n{{rows}};',
  rowTemplate: '({{sql:label}})',
  separator: 'comma-newline',
  customSeparator: '',
};

function sampleColumns(): ColumnSpec[] {
  return [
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
      ],
      unmapped: 'keep',
      fallback: '',
    },
    {
      id: 'created-source',
      kind: 'source',
      sourceIndex: 1,
      sourceName: 'created',
      outputName: 'created',
      included: false,
    },
    {
      id: 'created',
      kind: 'date',
      sourceIndex: 1,
      outputName: 'created_on',
      included: true,
      inputFormat: 'MM/DD/YYYY',
      outputFormat: 'YYYY-MM-DD',
      unparsed: 'blank',
      fallback: '',
    },
    {
      id: 'id',
      kind: 'uuid',
      outputName: 'id',
      included: true,
      values: ['already-generated'],
    },
    {
      id: 'status',
      kind: 'constant',
      outputName: 'status',
      included: true,
      value: 'open',
    },
  ];
}

describe('transformation recipes', () => {
  it('round-trips a setup without stored UUID values', () => {
    const recipe = toRecipe(sampleColumns(), ['code', 'created'], template);
    expect(JSON.stringify(recipe)).not.toContain('already-generated');
    const parsed = parseRecipe(JSON.parse(JSON.stringify(recipe)));
    expect(parsed).toEqual({ recipe });
    if (!('recipe' in parsed)) return;

    const applied = applyRecipe(parsed.recipe, ['created', 'code', 'note'], 2, {
      createId: (() => {
        let n = 0;
        return () => `col-${(n += 1)}`;
      })(),
      createUuid: (() => {
        let n = 0;
        return () => `uuid-${(n += 1)}`;
      })(),
    });

    expect(applied.warnings).toEqual([]);
    expect(applied.columns.map((column) => column.outputName)).toEqual([
      'code',
      'label',
      'created',
      'created_on',
      'id',
      'status',
    ]);
    const created = applied.columns.find((column) => column.kind === 'date');
    const label = applied.columns.find((column) => column.kind === 'mapped');
    const id = applied.columns.find((column) => column.kind === 'uuid');
    expect(created && created.kind === 'date' ? created.sourceIndex : -1).toBe(0);
    expect(label && label.kind === 'mapped' ? label.mappings : []).toEqual([
      { from: '1', to: 'A' },
      { from: '2', to: 'B' },
    ]);
    expect(id && id.kind === 'uuid' ? id.values : []).toEqual(['uuid-1', 'uuid-2']);
  });

  it('reports a source column the new file does not have', () => {
    const recipe = toRecipe(sampleColumns(), ['code', 'created'], template);
    const parsed = parseRecipe(recipe);
    if (!('recipe' in parsed)) throw new Error('expected a recipe');
    const applied = applyRecipe(parsed.recipe, ['code'], 0);
    expect(applied.warnings[0]).toContain('created');
    expect(applied.columns.some((column) => column.kind === 'date')).toBe(false);
  });

  it('still reads a mapped column saved with one sourceName', () => {
    const result = parseRecipe({
      version: 1,
      columns: [
        {
          kind: 'mapped',
          sourceName: 'code',
          outputName: 'label',
          included: true,
          mappings: [{ from: '1', to: 'A' }],
          unmapped: 'keep',
          fallback: '',
        },
      ],
    });
    if (!('recipe' in result)) throw new Error(result.error);
    const applied = applyRecipe(result.recipe, ['code', 'name'], 0);
    const mapped = applied.columns.find((column) => column.kind === 'mapped');
    expect(mapped && mapped.kind === 'mapped' ? mapped.sourceIndexes : []).toEqual([
      0,
    ]);
  });

  it('reapplies a split from the output name of another column', () => {
    const columns: ColumnSpec[] = [
      {
        id: 'label',
        kind: 'source',
        sourceIndex: 0,
        sourceName: 'code',
        outputName: 'label',
        included: true,
      },
      {
        id: 'cohort',
        kind: 'split',
        outputName: 'cohort',
        included: true,
        percent: 80,
        mode: 'mapped',
        groupColumnId: '',
        firstValue: 'D1',
        secondValue: 'D2',
        sourceColumnId: 'label',
        firstMappings: [{ from: '1', to: 'gold' }],
        secondMappings: [{ from: '1', to: 'gold-alt' }],
        unmapped: 'keep',
        fallback: '',
      },
    ];
    const parsed = parseRecipe(JSON.parse(JSON.stringify(toRecipe(columns, ['code'], template))));
    if (!('recipe' in parsed)) throw new Error(parsed.error);
    const applied = applyRecipe(parsed.recipe, ['code'], 0);
    const split = applied.columns.find((column) => column.kind === 'split');
    const label = applied.columns.find((column) => column.outputName === 'label');
    expect(split && split.kind === 'split' ? split.sourceColumnId : '').toBe(label?.id);
    expect(split && split.kind === 'split' ? split.firstMappings : []).toEqual([
      { from: '1', to: 'gold' },
    ]);
  });

  it('runs a fixed split across the whole file when the group column is missing', () => {
    const parsed = parseRecipe({
      version: 1,
      columns: [
        {
          kind: 'split',
          outputName: 'cohort',
          included: true,
          percent: 80,
          mode: 'fixed',
          groupName: 'label',
          firstValue: 'D1',
          secondValue: 'D2',
          unmapped: 'keep',
          fallback: '',
        },
      ],
    });
    if (!('recipe' in parsed)) throw new Error(parsed.error);
    const applied = applyRecipe(parsed.recipe, ['code'], 0);
    const split = applied.columns.find((column) => column.kind === 'split');
    expect(applied.warnings.join(' ')).toContain('label');
    expect(split && split.kind === 'split' ? split.groupColumnId : 'x').toBe('');
  });

  it('keeps a custom between-rows delimiter', () => {
    const custom: TemplateDraft = {
      ...template,
      separator: 'custom',
      customSeparator: ' | ',
    };
    const recipe = toRecipe(sampleColumns(), ['code', 'created'], custom);
    const parsed = parseRecipe(JSON.parse(JSON.stringify(recipe)));
    expect(parsed).toEqual({ recipe });
  });

  it('reads older templates that have no custom delimiter', () => {
    const result = parseRecipe({
      version: 1,
      columns: [],
      template: {
        wrapper: '',
        rowTemplate: '{{code}}',
        separator: 'newline',
      },
    });
    if (!('recipe' in result)) throw new Error(result.error);
    expect(result.recipe.template).toEqual({
      wrapper: '',
      rowTemplate: '{{code}}',
      separator: 'newline',
      customSeparator: '',
    });
  });

  it('rejects an unknown kind', () => {
    const result = parseRecipe({
      version: 1,
      columns: [{ kind: 'pivot', included: true, outputName: 'x' }],
    });
    expect('error' in result ? result.error : '').toMatch(/unknown kind/);
  });

  it('round-trips a file split with the transformation', () => {
    const recipe = toRecipe(sampleColumns(), ['code', 'created'], template, {
      kind: 'output',
      columnName: 'label',
      keepColumn: false,
    });
    const parsed = parseRecipe(JSON.parse(JSON.stringify(recipe)));
    expect(parsed).toEqual({ recipe });
    if (!('recipe' in parsed)) return;
    expect(parsed.recipe.fileSplit).toEqual({
      kind: 'output',
      columnName: 'label',
      keepColumn: false,
    });
  });

  it('round-trips an output delimiter with the transformation', () => {
    const recipe = toRecipe(
      sampleColumns(),
      ['code', 'created'],
      template,
      null,
      'tab',
    );
    const parsed = parseRecipe(JSON.parse(JSON.stringify(recipe)));
    expect(parsed).toEqual({ recipe });
    if (!('recipe' in parsed)) return;
    expect(parsed.recipe.outputDelimiter).toBe('tab');
  });

  it('still reads a transformation that has no file split', () => {
    const result = parseRecipe({
      version: 1,
      columns: [],
      template,
    });
    if (!('recipe' in result)) throw new Error(result.error);
    expect(result.recipe.fileSplit).toBeUndefined();
  });
});
