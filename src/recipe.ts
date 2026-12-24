import { OUTPUT_DELIMITER_CHOICES, type OutputDelimiterChoice } from './csv';
import type {
  ColumnSpec,
  IdFactory,
  SeparatorChoice,
  SplitMode,
  TemplateDraft,
  UnmappedBehavior,
  ValueMapping,
} from './types';

export const RECIPE_VERSION = 1;

type RecipeSource = {
  kind: 'source';
  sourceName: string;
  outputName: string;
  included: boolean;
};

type RecipeUuid = {
  kind: 'uuid';
  outputName: string;
  included: boolean;
};

type RecipeConstant = {
  kind: 'constant';
  outputName: string;
  included: boolean;
  value: string;
};

type RecipeMapped = {
  kind: 'mapped';
  sourceNames: string[];
  outputName: string;
  included: boolean;
  mappings: ValueMapping[];
  unmapped: UnmappedBehavior;
  fallback: string;
};

type RecipeSplit = {
  kind: 'split';
  outputName: string;
  included: boolean;
  percent: number;
  mode: SplitMode;
  groupName: string;
  firstValue: string;
  secondValue: string;
  sourceName: string;
  firstMappings: ValueMapping[];
  secondMappings: ValueMapping[];
  unmapped: UnmappedBehavior;
  fallback: string;
};

type RecipeDate = {
  kind: 'date';
  sourceName: string;
  outputName: string;
  included: boolean;
  inputFormat: string;
  outputFormat: string;
  unparsed: UnmappedBehavior;
  fallback: string;
};

export type RecipeColumn =
  | RecipeSource
  | RecipeUuid
  | RecipeConstant
  | RecipeMapped
  | RecipeDate
  | RecipeSplit;

export type RecipeFileSplit = {
  kind: 'source' | 'output';
  columnName: string;
  keepColumn: boolean;
};

export type TransformationRecipe = {
  version: typeof RECIPE_VERSION;
  columns: RecipeColumn[];
  template: TemplateDraft;
  fileSplit?: RecipeFileSplit;
  outputDelimiter?: OutputDelimiterChoice;
};

const UNMAPPED = new Set<UnmappedBehavior>(['keep', 'blank', 'fallback']);
const SEPARATORS = new Set<SeparatorChoice>([
  'newline',
  'comma-newline',
  'none',
  'custom',
]);
const OUTPUT_DELIMITERS = new Set<string>(OUTPUT_DELIMITER_CHOICES);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new Error(`${label} must be text.`);
  return value;
}

function readBoolean(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`${label} must be true or false.`);
  return value;
}

function readUnmapped(value: unknown, label: string): UnmappedBehavior {
  if (typeof value !== 'string' || !UNMAPPED.has(value as UnmappedBehavior)) {
    throw new Error(`${label} must be keep, blank, or fallback.`);
  }
  return value as UnmappedBehavior;
}

function readSourceNames(
  value: Record<string, unknown>,
  label: string,
): string[] {
  if (Array.isArray(value.sourceNames)) {
    if (value.sourceNames.length === 0) {
      throw new Error(`${label} needs a source column.`);
    }
    return value.sourceNames.map((name, index) =>
      readString(name, `${label} source ${index + 1}`),
    );
  }
  if (typeof value.sourceName === 'string' && value.sourceName !== '') {
    return [value.sourceName];
  }
  throw new Error(`${label} needs a source column.`);
}

function readOptionalString(value: unknown, label: string): string {
  if (value === undefined || value === null) return '';
  return readString(value, label);
}

function readPercent(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
    throw new Error(`${label} must be a number from 0 to 100.`);
  }
  return value;
}

function readSplitMode(value: unknown, label: string): SplitMode {
  if (value === 'fixed' || value === 'mapped') return value;
  throw new Error(`${label} must be fixed or mapped.`);
}

function readMappingList(value: unknown): ValueMapping[] {
  if (value === undefined) return [];
  return readMappings(value);
}

function readMappings(value: unknown): ValueMapping[] {
  if (!Array.isArray(value)) throw new Error('Mappings must be a list.');
  return value.map((entry, index) => {
    if (!isRecord(entry)) {
      throw new Error(`Mapping ${index + 1} must be a from/to pair.`);
    }
    return {
      from: readString(entry.from, `Mapping ${index + 1} from`),
      to: readString(entry.to, `Mapping ${index + 1} to`),
    };
  });
}

function readOutputDelimiter(
  value: unknown,
): OutputDelimiterChoice | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string' || !OUTPUT_DELIMITERS.has(value)) {
    throw new Error(
      'The output delimiter must be source, comma, semicolon, tab, or pipe.',
    );
  }
  return value as OutputDelimiterChoice;
}

function readFileSplit(value: unknown): RecipeFileSplit | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) throw new Error('The file split must be an object.');
  const kind = value.kind;
  if (kind !== 'source' && kind !== 'output') {
    throw new Error('The file split kind must be source or output.');
  }
  return {
    kind,
    columnName: readString(value.columnName, 'File split column'),
    keepColumn: readBoolean(value.keepColumn, 'File split keep column'),
  };
}

function readTemplate(value: unknown): TemplateDraft {
  if (!isRecord(value)) {
    return { wrapper: '', rowTemplate: '', separator: 'newline', customSeparator: '' };
  }
  const separator = value.separator ?? 'newline';
  if (typeof separator !== 'string' || !SEPARATORS.has(separator as SeparatorChoice)) {
    throw new Error('Template separator must be newline, comma-newline, none, or custom.');
  }
  return {
    wrapper: typeof value.wrapper === 'string' ? value.wrapper : '',
    rowTemplate: typeof value.rowTemplate === 'string' ? value.rowTemplate : '',
    separator: separator as SeparatorChoice,
    customSeparator: readOptionalString(value.customSeparator, 'Template delimiter'),
    ...(value.columnsInRowTemplateOrder === true
      ? { columnsInRowTemplateOrder: true }
      : {}),
  };
}

function readColumn(value: unknown, index: number): RecipeColumn {
  if (!isRecord(value)) throw new Error(`Column ${index + 1} is not an object.`);
  const label = `Column ${index + 1}`;
  const included = readBoolean(value.included, `${label} included`);
  const outputName = readString(value.outputName, `${label} output name`);
  const kind = value.kind;
  switch (kind) {
    case 'source':
      return {
        kind: 'source',
        sourceName: readString(value.sourceName, `${label} source name`),
        outputName,
        included,
      };
    case 'uuid':
      return { kind: 'uuid', outputName, included };
    case 'constant':
      return {
        kind: 'constant',
        outputName,
        included,
        value: readString(value.value, `${label} value`),
      };
    case 'mapped':
      return {
        kind: 'mapped',
        sourceNames: readSourceNames(value, label),
        outputName,
        included,
        mappings: readMappings(value.mappings),
        unmapped: readUnmapped(value.unmapped, `${label} unmapped behavior`),
        fallback: readString(value.fallback, `${label} fallback`),
      };
    case 'split':
      return {
        kind: 'split',
        outputName,
        included,
        percent: readPercent(value.percent, `${label} percentage`),
        mode: readSplitMode(value.mode, `${label} mode`),
        groupName: readOptionalString(value.groupName, `${label} group column`),
        firstValue: readOptionalString(value.firstValue, `${label} first value`),
        secondValue: readOptionalString(value.secondValue, `${label} second value`),
        sourceName: readOptionalString(value.sourceName, `${label} source column`),
        firstMappings: readMappingList(value.firstMappings),
        secondMappings: readMappingList(value.secondMappings),
        unmapped: readUnmapped(value.unmapped, `${label} unmapped behavior`),
        fallback: readOptionalString(value.fallback, `${label} fallback`),
      };
    case 'date':
      return {
        kind: 'date',
        sourceName: readString(value.sourceName, `${label} source name`),
        outputName,
        included,
        inputFormat: readString(value.inputFormat, `${label} input format`),
        outputFormat: readString(value.outputFormat, `${label} output format`),
        unparsed: readUnmapped(value.unparsed, `${label} unparsed behavior`),
        fallback: readString(value.fallback, `${label} fallback`),
      };
    default:
      throw new Error(`${label} has an unknown kind.`);
  }
}

export function toRecipe(
  columns: ColumnSpec[],
  headers: string[],
  template: TemplateDraft,
  fileSplit?: RecipeFileSplit | null,
  outputDelimiter?: OutputDelimiterChoice | null,
): TransformationRecipe {
  const recipeColumns: RecipeColumn[] = [];
  for (const column of columns) {
    switch (column.kind) {
      case 'source':
        recipeColumns.push({
          kind: 'source',
          sourceName: column.sourceName,
          outputName: column.outputName,
          included: column.included,
        });
        break;
      case 'uuid':
        recipeColumns.push({
          kind: 'uuid',
          outputName: column.outputName,
          included: column.included,
        });
        break;
      case 'constant':
        recipeColumns.push({
          kind: 'constant',
          outputName: column.outputName,
          included: column.included,
          value: column.value,
        });
        break;
      case 'mapped': {
        const sourceNames = column.sourceIndexes.map(
          (index) => headers[index] ?? '',
        );
        if (sourceNames.length === 0 || sourceNames.some((name) => name === '')) {
          break;
        }
        recipeColumns.push({
          kind: 'mapped',
          sourceNames,
          outputName: column.outputName,
          included: column.included,
          mappings: column.mappings.map((mapping) => ({ ...mapping })),
          unmapped: column.unmapped,
          fallback: column.fallback,
        });
        break;
      }
      case 'split': {
        const outputNameOf = (id: string) =>
          columns.find((item) => item.id === id)?.outputName.trim() ?? '';
        recipeColumns.push({
          kind: 'split',
          outputName: column.outputName,
          included: column.included,
          percent: column.percent,
          mode: column.mode,
          groupName:
            column.mode === 'fixed' ? outputNameOf(column.groupColumnId) : '',
          firstValue: column.firstValue,
          secondValue: column.secondValue,
          sourceName:
            column.mode === 'mapped' ? outputNameOf(column.sourceColumnId) : '',
          firstMappings: column.firstMappings.map((mapping) => ({ ...mapping })),
          secondMappings: column.secondMappings.map((mapping) => ({ ...mapping })),
          unmapped: column.unmapped,
          fallback: column.fallback,
        });
        break;
      }
      case 'date': {
        const sourceName = headers[column.sourceIndex];
        if (!sourceName) break;
        recipeColumns.push({
          kind: 'date',
          sourceName,
          outputName: column.outputName,
          included: column.included,
          inputFormat: column.inputFormat,
          outputFormat: column.outputFormat,
          unparsed: column.unparsed,
          fallback: column.fallback,
        });
        break;
      }
    }
  }
  return {
    version: RECIPE_VERSION,
    columns: recipeColumns,
    template: { ...template },
    ...(fileSplit
      ? {
          fileSplit: {
            kind: fileSplit.kind,
            columnName: fileSplit.columnName,
            keepColumn: fileSplit.keepColumn,
          },
        }
      : {}),
    ...(outputDelimiter && outputDelimiter !== 'source'
      ? { outputDelimiter }
      : {}),
  };
}

export function parseRecipe(
  value: unknown,
): { recipe: TransformationRecipe } | { error: string } {
  try {
    if (!isRecord(value)) return { error: 'The transformation file is not a JSON object.' };
    if (value.version !== RECIPE_VERSION) {
      return { error: 'This transformation file is not a supported version.' };
    }
    if (!Array.isArray(value.columns)) {
      return { error: 'The transformation file has no column list.' };
    }
    const fileSplit = readFileSplit(value.fileSplit);
    const outputDelimiter = readOutputDelimiter(value.outputDelimiter);
    return {
      recipe: {
        version: RECIPE_VERSION,
        columns: value.columns.map((column, index) => readColumn(column, index)),
        template: readTemplate(value.template),
        ...(fileSplit ? { fileSplit } : {}),
        ...(outputDelimiter && outputDelimiter !== 'source'
          ? { outputDelimiter }
          : {}),
      },
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Could not read that transformation.',
    };
  }
}

function nextId(options?: IdFactory): string {
  return options?.createId?.() ?? crypto.randomUUID();
}

function nextUuid(options?: IdFactory): string {
  return options?.createUuid?.() ?? crypto.randomUUID();
}

export function applyRecipe(
  recipe: TransformationRecipe,
  headers: string[],
  rowCount: number,
  options?: IdFactory,
): { columns: ColumnSpec[]; warnings: string[] } {
  const warnings: string[] = [];
  const columns: ColumnSpec[] = [];
  const usedSourceIndexes = new Set<number>();
  const splitLinks: { id: string; groupName: string; sourceName: string }[] = [];

  const findSource = (sourceName: string, consume: boolean): number | null => {
    const matches = headers.flatMap((header, index) =>
      header === sourceName ? [index] : [],
    );
    const index = consume
      ? matches.find((item) => !usedSourceIndexes.has(item))
      : matches[0];
    if (index === undefined) return null;
    if (consume) usedSourceIndexes.add(index);
    return index;
  };

  for (const column of recipe.columns) {
    if (column.kind === 'uuid') {
      columns.push({
        id: nextId(options),
        kind: 'uuid',
        outputName: column.outputName,
        included: column.included,
        values: Array.from({ length: rowCount }, () => nextUuid(options)),
      });
      continue;
    }
    if (column.kind === 'constant') {
      columns.push({
        id: nextId(options),
        kind: 'constant',
        outputName: column.outputName,
        included: column.included,
        value: column.value,
      });
      continue;
    }

    if (column.kind === 'split') {
      const id = nextId(options);
      splitLinks.push({
        id,
        groupName: column.groupName.trim(),
        sourceName: column.sourceName.trim(),
      });
      columns.push({
        id,
        kind: 'split',
        outputName: column.outputName,
        included: column.included,
        percent: column.percent,
        mode: column.mode,
        groupColumnId: '',
        firstValue: column.firstValue,
        secondValue: column.secondValue,
        sourceColumnId: '',
        firstMappings: column.firstMappings.map((mapping) => ({ ...mapping })),
        secondMappings: column.secondMappings.map((mapping) => ({ ...mapping })),
        unmapped: column.unmapped,
        fallback: column.fallback,
      });
      continue;
    }

    if (column.kind === 'mapped') {
      const sourceIndexes: number[] = [];
      let missingName = '';
      for (const sourceName of column.sourceNames) {
        const index = findSource(sourceName, false);
        if (index === null) {
          missingName = sourceName;
          break;
        }
        sourceIndexes.push(index);
      }
      if (missingName || sourceIndexes.length === 0) {
        warnings.push(
          `No column named "${missingName || column.sourceNames[0] || ''}" for "${column.outputName}".`,
        );
        continue;
      }
      columns.push({
        id: nextId(options),
        kind: 'mapped',
        sourceIndexes,
        outputName: column.outputName,
        included: column.included,
        mappings: column.mappings.map((mapping) => ({ ...mapping })),
        unmapped: column.unmapped,
        fallback: column.fallback,
      });
      continue;
    }

    const sourceIndex = findSource(column.sourceName, column.kind === 'source');
    if (sourceIndex === null) {
      warnings.push(
        column.kind === 'source'
          ? `No column named "${column.sourceName}" in this file.`
          : `No column named "${column.sourceName}" for "${column.outputName}".`,
      );
      continue;
    }

    if (column.kind === 'source') {
      columns.push({
        id: nextId(options),
        kind: 'source',
        sourceIndex,
        sourceName: headers[sourceIndex] ?? column.sourceName,
        outputName: column.outputName,
        included: column.included,
      });
      continue;
    }
    columns.push({
      id: nextId(options),
      kind: 'date',
      sourceIndex,
      outputName: column.outputName,
      included: column.included,
      inputFormat: column.inputFormat,
      outputFormat: column.outputFormat,
      unparsed: column.unparsed,
      fallback: column.fallback,
    });
  }

  for (const link of splitLinks) {
    const column = columns.find((item) => item.id === link.id);
    if (!column || column.kind !== 'split') continue;
    const wanted = column.mode === 'mapped' ? link.sourceName : link.groupName;
    if (wanted === '') continue;
    const match = columns.find(
      (item) => item.id !== column.id && item.outputName.trim() === wanted,
    );
    if (!match) {
      warnings.push(
        column.mode === 'mapped'
          ? `No column named "${wanted}" for "${column.outputName}".`
          : `No column named "${wanted}" for "${column.outputName}". The split runs across the whole file.`,
      );
      continue;
    }
    if (column.mode === 'mapped') column.sourceColumnId = match.id;
    else column.groupColumnId = match.id;
  }

  return { columns, warnings };
}
