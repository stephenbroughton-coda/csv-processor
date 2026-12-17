import { formatDateColumn, patternError } from './dates';
import type {
  ColumnSpec,
  DateColumn,
  IdFactory,
  MappedColumn,
  SplitColumn,
  UnmappedBehavior,
  ValueMapping,
} from './types';

export function uniqueOutputName(
  base: string,
  columns: { outputName: string }[],
): string {
  const seed = base.trim() || 'column';
  const taken = new Set(columns.map((column) => column.outputName.trim()));
  if (!taken.has(seed)) return seed;
  let suffix = 2;
  while (taken.has(`${seed}_${suffix}`)) suffix += 1;
  return `${seed}_${suffix}`;
}

function nextId(options?: IdFactory): string {
  return options?.createId?.() ?? crypto.randomUUID();
}

function nextUuid(options?: IdFactory): string {
  return options?.createUuid?.() ?? crypto.randomUUID();
}

export function columnsFromHeaders(
  headers: string[],
  options?: IdFactory,
): ColumnSpec[] {
  const columns: ColumnSpec[] = [];
  headers.forEach((header, sourceIndex) => {
    const sourceName = header || `Column ${sourceIndex + 1}`;
    columns.push({
      id: nextId(options),
      kind: 'source',
      sourceIndex,
      sourceName,
      outputName: uniqueOutputName(sourceName, columns),
      included: true,
    });
  });
  return columns;
}

function disambiguateSourceNames(columns: ColumnSpec[]): ColumnSpec[] {
  const result: ColumnSpec[] = [];
  for (const column of columns) {
    if (
      column.kind === 'source' &&
      column.outputName.trim() === column.sourceName.trim()
    ) {
      const sourcesSoFar = result.filter((item) => item.kind === 'source');
      result.push({
        ...column,
        outputName: uniqueOutputName(column.sourceName, sourcesSoFar),
      });
      continue;
    }
    result.push(column);
  }
  return result;
}

export function reconcileColumns(
  previous: ColumnSpec[],
  headers: string[],
  rowCount: number,
  options?: IdFactory,
): ColumnSpec[] {
  const ordered: ColumnSpec[] = [];
  const usedSourceIndexes = new Set<number>();

  for (const column of previous) {
    if (column.kind === 'source') {
      if (
        column.sourceIndex >= headers.length ||
        usedSourceIndexes.has(column.sourceIndex)
      ) {
        continue;
      }
      const sourceName =
        headers[column.sourceIndex] || `Column ${column.sourceIndex + 1}`;
      const renamed = column.outputName.trim() !== column.sourceName.trim();
      ordered.push({
        ...column,
        sourceName,
        outputName: renamed ? column.outputName : sourceName,
      });
      usedSourceIndexes.add(column.sourceIndex);
      continue;
    }
    if (column.kind === 'uuid') {
      ordered.push({
        ...column,
        values: Array.from({ length: rowCount }, () => nextUuid(options)),
      });
      continue;
    }
    if (
      column.kind === 'mapped' &&
      (column.sourceIndexes.length === 0 ||
        column.sourceIndexes.some((index) => index >= headers.length))
    ) {
      continue;
    }
    if (column.kind === 'date' && column.sourceIndex >= headers.length) {
      continue;
    }
    ordered.push(column);
  }

  return disambiguateSourceNames(ordered);
}

export function addSourceColumn(
  columns: ColumnSpec[],
  headers: string[],
  sourceIndex: number,
  options?: IdFactory,
): ColumnSpec[] {
  const listed = columns.some(
    (column) => column.kind === 'source' && column.sourceIndex === sourceIndex,
  );
  if (listed || sourceIndex < 0 || sourceIndex >= headers.length) return columns;
  const sourceName = headers[sourceIndex] || `Column ${sourceIndex + 1}`;
  return [
    ...columns,
    {
      id: nextId(options),
      kind: 'source',
      sourceIndex,
      sourceName,
      outputName: uniqueOutputName(sourceName, columns),
      included: true,
    },
  ];
}

export function addAllSourceColumns(
  columns: ColumnSpec[],
  headers: string[],
  options?: IdFactory,
): ColumnSpec[] {
  return headers.reduce(
    (current, _, sourceIndex) =>
      addSourceColumn(current, headers, sourceIndex, options),
    columns,
  );
}

export function moveColumnTo(
  columns: ColumnSpec[],
  index: number,
  targetIndex: number,
): ColumnSpec[] {
  if (index < 0 || index >= columns.length) return columns;
  const target = Math.min(Math.max(targetIndex, 0), columns.length - 1);
  if (target === index) return columns;
  const next = columns.slice();
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return next;
}

export function removeColumn(columns: ColumnSpec[], id: string): ColumnSpec[] {
  return columns.filter((column) => column.id !== id);
}

export function addUuidColumn(
  columns: ColumnSpec[],
  rowCount: number,
  options?: IdFactory,
): ColumnSpec[] {
  return [
    ...columns,
    {
      id: nextId(options),
      kind: 'uuid',
      outputName: uniqueOutputName('id', columns),
      included: true,
      values: Array.from({ length: rowCount }, () => nextUuid(options)),
    },
  ];
}

export function addConstantColumn(
  columns: ColumnSpec[],
  options?: IdFactory,
): ColumnSpec[] {
  return [
    ...columns,
    {
      id: nextId(options),
      kind: 'constant',
      outputName: uniqueOutputName('value', columns),
      included: true,
      value: '',
    },
  ];
}

export function addMappedColumn(
  columns: ColumnSpec[],
  sourceIndex: number,
  sourceName: string,
  afterId?: string,
  options?: IdFactory,
): ColumnSpec[] {
  const mapped: MappedColumn = {
    id: nextId(options),
    kind: 'mapped',
    sourceIndexes: [sourceIndex],
    outputName: uniqueOutputName(`${sourceName} mapped`, columns),
    included: true,
    mappings: [{ from: '', to: '' }],
    unmapped: 'keep',
    fallback: '',
  };
  return insertColumn(columns, mapped, afterId);
}

export function addSplitColumn(
  columns: ColumnSpec[],
  options?: IdFactory,
): ColumnSpec[] {
  const split: SplitColumn = {
    id: nextId(options),
    kind: 'split',
    outputName: uniqueOutputName('split', columns),
    included: true,
    percent: 80,
    mode: 'fixed',
    groupColumnId: '',
    firstValue: '',
    secondValue: '',
    sourceColumnId: '',
    firstMappings: [{ from: '', to: '' }],
    secondMappings: [{ from: '', to: '' }],
    unmapped: 'keep',
    fallback: '',
  };
  return [...columns, split];
}

export function addDateColumn(
  columns: ColumnSpec[],
  sourceIndex: number,
  sourceName: string,
  afterId?: string,
  options?: IdFactory,
): ColumnSpec[] {
  const date: DateColumn = {
    id: nextId(options),
    kind: 'date',
    sourceIndex,
    outputName: uniqueOutputName(`${sourceName} formatted`, columns),
    included: true,
    inputFormat: 'auto',
    outputFormat: 'YYYY-MM-DD',
    unparsed: 'keep',
    fallback: '',
  };
  return insertColumn(columns, date, afterId);
}

function insertColumn(
  columns: ColumnSpec[],
  column: ColumnSpec,
  afterId?: string,
): ColumnSpec[] {
  if (!afterId) return [...columns, column];
  const index = columns.findIndex((item) => item.id === afterId);
  if (index === -1) return [...columns, column];
  const next = columns.slice();
  next.splice(index + 1, 0, column);
  return next;
}

export function parseMappingText(text: string): {
  mappings: ValueMapping[];
  errors: string[];
} {
  const mappings: ValueMapping[] = [];
  const errors: string[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    if (line.trim() === '') return;
    const arrow = line.includes('->') ? line.indexOf('->') : line.indexOf('→');
    const arrowLength = line.includes('->') ? 2 : 1;
    if (arrow === -1) {
      errors.push(`Line ${index + 1} should look like "1 -> A".`);
      return;
    }
    mappings.push({
      from: line.slice(0, arrow).trim(),
      to: line.slice(arrow + arrowLength).trim(),
    });
  });
  return { mappings, errors };
}

export function activeMappings(mappings: ValueMapping[]): ValueMapping[] {
  return mappings.filter(
    (mapping) => mapping.from.trim() !== '' || mapping.to.trim() !== '',
  );
}

export const MAP_KEY_SEPARATOR = ' | ';

/** One source cell is matched as itself. Several are joined, in order, after trimming. */
export function mapLookupKey(values: string[]): string {
  if (values.length <= 1) return values[0] ?? '';
  return values.map((value) => value.trim()).join(MAP_KEY_SEPARATOR);
}

export function applyValueMap(
  value: string,
  mappings: ValueMapping[],
  unmapped: UnmappedBehavior,
  fallback: string,
): string {
  const key = value.trim();
  for (const mapping of activeMappings(mappings)) {
    if (mapping.from.trim() === key) return mapping.to;
  }
  if (unmapped === 'blank') return '';
  if (unmapped === 'fallback') return fallback;
  return value;
}

/** Rows that receive the first value. A halfway count goes to the first value. */
export function firstShareCount(rowCount: number, percent: number): number {
  if (!Number.isFinite(percent) || rowCount <= 0) return 0;
  const share = Math.min(100, Math.max(0, percent));
  return Math.round((rowCount * share) / 100);
}

/** True where the row receives the first value or the first mapping. */
export function assignFirstShare(
  groupValues: string[] | null,
  rowCount: number,
  percent: number,
): boolean[] {
  const first = Array.from({ length: rowCount }, () => false);
  const groups = new Map<string, number[]>();
  const indexesOf = (key: string): number[] => {
    const existing = groups.get(key);
    if (existing) return existing;
    const created: number[] = [];
    groups.set(key, created);
    return created;
  };
  if (!groupValues) {
    for (let index = 0; index < rowCount; index += 1) indexesOf('').push(index);
  } else {
    for (let index = 0; index < rowCount; index += 1) {
      indexesOf((groupValues[index] ?? '').trim()).push(index);
    }
  }
  for (const indexes of groups.values()) {
    const count = firstShareCount(indexes.length, percent);
    for (let index = 0; index < count; index += 1) {
      const rowIndex = indexes[index];
      if (rowIndex !== undefined) first[rowIndex] = true;
    }
  }
  return first;
}

function splitDependencyId(column: SplitColumn): string {
  return column.mode === 'mapped' ? column.sourceColumnId : column.groupColumnId;
}

function orderedSplits(columns: ColumnSpec[]): SplitColumn[] {
  const splits = columns.filter(
    (column): column is SplitColumn => column.kind === 'split',
  );
  const byId = new Map(splits.map((column) => [column.id, column]));
  const ordered: SplitColumn[] = [];
  const done = new Set<string>();
  const visiting = new Set<string>();

  const visit = (column: SplitColumn) => {
    if (done.has(column.id) || visiting.has(column.id)) return;
    visiting.add(column.id);
    const dependency = byId.get(splitDependencyId(column));
    if (dependency) visit(dependency);
    visiting.delete(column.id);
    done.add(column.id);
    ordered.push(column);
  };

  for (const column of splits) visit(column);
  return ordered;
}

function splitValues(
  column: SplitColumn,
  rowCount: number,
  values: Map<string, string[]>,
): string[] {
  if (column.mode === 'mapped') {
    const sourceValues =
      values.get(column.sourceColumnId) ??
      Array.from({ length: rowCount }, () => '');
    const first = assignFirstShare(sourceValues, rowCount, column.percent);
    return first.map((isFirst, index) =>
      applyValueMap(
        sourceValues[index] ?? '',
        isFirst ? column.firstMappings : column.secondMappings,
        column.unmapped,
        column.fallback,
      ),
    );
  }
  const groupValues = column.groupColumnId
    ? (values.get(column.groupColumnId) ??
      Array.from({ length: rowCount }, () => ''))
    : null;
  const first = assignFirstShare(groupValues, rowCount, column.percent);
  return first.map((isFirst) =>
    isFirst ? column.firstValue : column.secondValue,
  );
}

const PREVIEW_GROUPS = 8;

export function splitPreview(
  column: SplitColumn,
  values: Map<string, string[]>,
  rowCount: number,
): string[] {
  if (rowCount === 0) return ['This file has no data rows.'];
  if (column.mode === 'mapped' && column.sourceColumnId === '') {
    return ['Choose the column to map from.'];
  }
  if (column.mode === 'mapped' && !values.has(column.sourceColumnId)) {
    return ['Choose a column that is still in this file.'];
  }
  if (
    column.mode === 'fixed' &&
    column.groupColumnId !== '' &&
    !values.has(column.groupColumnId)
  ) {
    return ['The column this split follows is no longer in this file.'];
  }

  const grouped =
    column.mode === 'mapped'
      ? (values.get(column.sourceColumnId) ?? null)
      : column.groupColumnId
        ? (values.get(column.groupColumnId) ?? null)
        : null;
  const first = assignFirstShare(grouped, rowCount, column.percent);
  const order: string[] = [];
  const counts = new Map<string, { total: number; first: number }>();
  for (let index = 0; index < rowCount; index += 1) {
    const key = grouped ? (grouped[index] ?? '').trim() : '';
    const group = counts.get(key);
    if (group) {
      group.total += 1;
      if (first[index]) group.first += 1;
      continue;
    }
    order.push(key);
    counts.set(key, { total: 1, first: first[index] ? 1 : 0 });
  }

  const firstLabel =
    column.mode === 'mapped' ? 'the first mapping' : quoted(column.firstValue);
  const secondLabel =
    column.mode === 'mapped' ? 'the second mapping' : quoted(column.secondValue);
  const lines = order.slice(0, PREVIEW_GROUPS).map((key) => {
    const group = counts.get(key);
    const total = group?.total ?? 0;
    const firstCount = group?.first ?? 0;
    const where = grouped ? `${shownKey(key)}: ` : '';
    return `${where}${sharePhrase(firstCount, firstLabel)} ${sharePhrase(total - firstCount, secondLabel)}`;
  });
  if (order.length > PREVIEW_GROUPS) {
    lines.push(`And ${order.length - PREVIEW_GROUPS} more values.`);
  }
  return lines;
}

function sharePhrase(count: number, label: string): string {
  return `${count} ${count === 1 ? 'row gets' : 'rows get'} ${label}.`;
}

function quoted(value: string): string {
  return `"${value}"`;
}

function shownKey(value: string): string {
  return value === '' ? '(blank)' : `"${value}"`;
}

function cellValue(
  column: Exclude<ColumnSpec, SplitColumn>,
  row: string[],
  rowIndex: number,
  formattedDates: Map<string, string[]>,
): string {
  switch (column.kind) {
    case 'source':
      return row[column.sourceIndex] ?? '';
    case 'uuid':
      return column.values[rowIndex] ?? '';
    case 'constant':
      return column.value;
    case 'mapped':
      return applyValueMap(
        mapLookupKey(column.sourceIndexes.map((index) => row[index] ?? '')),
        column.mappings,
        column.unmapped,
        column.fallback,
      );
    case 'date':
      return formattedDates.get(column.id)?.[rowIndex] ?? '';
  }
}

export function columnValues(
  dataRows: string[][],
  columns: ColumnSpec[],
): Map<string, string[]> {
  const formattedDates = new Map<string, string[]>();
  for (const column of columns) {
    if (column.kind !== 'date') continue;
    formattedDates.set(
      column.id,
      formatDateColumn(
        dataRows.map((row) => row[column.sourceIndex] ?? ''),
        column.inputFormat,
        column.outputFormat,
        column.unparsed,
        column.fallback,
      ),
    );
  }

  const values = new Map<string, string[]>();
  for (const column of columns) {
    if (column.kind === 'split') continue;
    values.set(
      column.id,
      dataRows.map((row, rowIndex) =>
        cellValue(column, row, rowIndex, formattedDates),
      ),
    );
  }
  for (const column of orderedSplits(columns)) {
    values.set(column.id, splitValues(column, dataRows.length, values));
  }
  return values;
}

export function applyTransform(
  dataRows: string[][],
  columns: ColumnSpec[],
): { headers: string[]; rows: string[][] } {
  const active = columns.filter((column) => column.included);
  const values = columnValues(dataRows, columns);
  return {
    headers: active.map((column) => column.outputName.trim()),
    rows: dataRows.map((_, rowIndex) =>
      active.map((column) => values.get(column.id)?.[rowIndex] ?? ''),
    ),
  };
}

export function validateColumns(
  columns: ColumnSpec[],
  headerCount: number,
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const active = columns.filter((column) => column.included);

  if (active.length === 0) {
    errors.push('Include at least one column in the transformed file.');
  }

  const names = new Map<string, number>();
  let missingName = false;
  for (const column of active) {
    const name = column.outputName.trim();
    if (name === '') {
      missingName = true;
      continue;
    }
    names.set(name, (names.get(name) ?? 0) + 1);
  }
  if (missingName) {
    errors.push('Every included column needs an output name.');
  }
  for (const [name, count] of names) {
    if (count > 1) errors.push(`"${name}" is used by more than one column.`);
  }

  for (const column of columns) {
    if (column.kind === 'date' && column.included) {
      const label = column.outputName.trim() || 'Date column';
      if (column.sourceIndex < 0 || column.sourceIndex >= headerCount) {
        errors.push(`"${label}" points at a column that is no longer in the file.`);
      }
      const inputProblem =
        column.inputFormat === 'auto' ? null : patternError(column.inputFormat);
      const outputProblem = patternError(column.outputFormat);
      if (inputProblem) errors.push(`"${label}" input format: ${inputProblem}`);
      if (outputProblem) errors.push(`"${label}" output format: ${outputProblem}`);
    }
    if (column.kind !== 'mapped') continue;
    if (
      column.sourceIndexes.length === 0 ||
      column.sourceIndexes.some(
        (index) => index < 0 || index >= headerCount,
      )
    ) {
      errors.push(
        `"${column.outputName.trim() || 'Mapped column'}" points at a column that is no longer in the file.`,
      );
      continue;
    }
    const keys = new Map<string, number>();
    for (const mapping of activeMappings(column.mappings)) {
      const key = mapping.from.trim();
      keys.set(key, (keys.get(key) ?? 0) + 1);
    }
    for (const [key, count] of keys) {
      if (count < 2) continue;
      const label = column.outputName.trim() || 'Mapped column';
      const shown = key === '' ? '(blank)' : key;
      warnings.push(
        `"${label}" maps "${shown}" more than once. The first mapping is used.`,
      );
    }
  }

  const knownIds = new Set(columns.map((column) => column.id));
  const cyclic = splitCycles(columns);
  for (const column of columns) {
    if (column.kind !== 'split') continue;
    const label = column.outputName.trim() || 'Split column';
    if (column.included) {
      if (!Number.isFinite(column.percent) || column.percent < 0 || column.percent > 100) {
        errors.push(`"${label}" percentage must be from 0 to 100.`);
      }
      const dependencyId = splitDependencyId(column);
      if (column.mode === 'mapped' && dependencyId === '') {
        errors.push(`"${label}" needs a column to map from.`);
      } else if (dependencyId === column.id) {
        errors.push(`"${label}" follows itself.`);
      } else if (dependencyId !== '' && !knownIds.has(dependencyId)) {
        errors.push(`"${label}" follows a column that is no longer in the file.`);
      } else if (cyclic.has(column.id)) {
        errors.push(`"${label}" depends on a column that also depends on it.`);
      }
    }
    warnDuplicateMappings(warnings, label, column.firstMappings, 'first mapping');
    warnDuplicateMappings(warnings, label, column.secondMappings, 'second mapping');
  }

  return { errors, warnings };
}

function warnDuplicateMappings(
  warnings: string[],
  label: string,
  mappings: ValueMapping[],
  which: string,
): void {
  const keys = new Map<string, number>();
  for (const mapping of activeMappings(mappings)) {
    const key = mapping.from.trim();
    keys.set(key, (keys.get(key) ?? 0) + 1);
  }
  for (const [key, count] of keys) {
    if (count < 2) continue;
    const shown = key === '' ? '(blank)' : key;
    warnings.push(
      `"${label}" ${which} lists "${shown}" more than once. The first mapping is used.`,
    );
  }
}

function splitCycles(columns: ColumnSpec[]): Set<string> {
  const splits = columns.filter(
    (column): column is SplitColumn => column.kind === 'split',
  );
  const byId = new Map(splits.map((column) => [column.id, column]));
  const cyclic = new Set<string>();
  const state = new Map<string, 'visiting' | 'done'>();

  const visit = (id: string, stack: string[]) => {
    const mark = state.get(id);
    if (mark === 'done') return;
    if (mark === 'visiting') {
      const start = stack.indexOf(id);
      for (const item of stack.slice(start)) cyclic.add(item);
      return;
    }
    state.set(id, 'visiting');
    const dependency = byId.get(id);
    if (dependency) {
      const nextId = splitDependencyId(dependency);
      if (byId.has(nextId)) visit(nextId, [...stack, id]);
    }
    state.set(id, 'done');
  };

  for (const column of splits) visit(column.id, []);
  return cyclic;
}
