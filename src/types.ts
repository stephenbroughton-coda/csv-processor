export const DELIMITERS = [',', ';', '\t', '|'] as const;

export type Delimiter = (typeof DELIMITERS)[number];

export type ValueMapping = {
  from: string;
  to: string;
};

export type UnmappedBehavior = 'keep' | 'blank' | 'fallback';

export type SourceColumn = {
  id: string;
  kind: 'source';
  sourceIndex: number;
  sourceName: string;
  outputName: string;
  included: boolean;
};

export type UuidColumn = {
  id: string;
  kind: 'uuid';
  outputName: string;
  included: boolean;
  values: string[];
};

export type ConstantColumn = {
  id: string;
  kind: 'constant';
  outputName: string;
  included: boolean;
  value: string;
};

export type MappedColumn = {
  id: string;
  kind: 'mapped';
  sourceIndexes: number[];
  outputName: string;
  included: boolean;
  mappings: ValueMapping[];
  unmapped: UnmappedBehavior;
  fallback: string;
};

export type SplitMode = 'fixed' | 'mapped';

export type SplitColumn = {
  id: string;
  kind: 'split';
  outputName: string;
  included: boolean;
  /** Share of rows, from 0 to 100, that receive the first value or first mapping. */
  percent: number;
  mode: SplitMode;
  /** Fixed mode. Empty means the share is counted across the whole file. */
  groupColumnId: string;
  firstValue: string;
  secondValue: string;
  /** Mapped mode. The column whose output is mapped, and whose values are split separately. */
  sourceColumnId: string;
  firstMappings: ValueMapping[];
  secondMappings: ValueMapping[];
  unmapped: UnmappedBehavior;
  fallback: string;
};

export type DateColumn = {
  id: string;
  kind: 'date';
  sourceIndex: number;
  outputName: string;
  included: boolean;
  /** `auto` detects the input pattern. Any other value is a pattern such as `MM/DD/YYYY`. */
  inputFormat: string;
  outputFormat: string;
  unparsed: UnmappedBehavior;
  fallback: string;
};

export type ColumnSpec =
  | SourceColumn
  | UuidColumn
  | ConstantColumn
  | MappedColumn
  | DateColumn
  | SplitColumn;

export type IdFactory = {
  createId?: () => string;
  createUuid?: () => string;
};

export type SeparatorChoice = 'newline' | 'comma-newline' | 'none' | 'custom';

export type TemplateDraft = {
  wrapper: string;
  rowTemplate: string;
  separator: SeparatorChoice;
  /** Used when separator is custom. `\n` and `\t` are escapes, not raw characters. */
  customSeparator: string;
  /** Lists `{{$columns}}` in the order the row template places them, leaving out the rest. */
  columnsInRowTemplateOrder?: boolean;
};
