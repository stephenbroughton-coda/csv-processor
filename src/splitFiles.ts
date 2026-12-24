export type SplitFileGroup = {
  value: string;
  rowCount: number;
  filename: string;
  headers: string[];
  rows: string[][];
};

export type SplitTransformedFileInput = {
  baseName: string;
  headers: string[];
  rows: string[][];
  groupValues: string[];
  keepColumn: boolean;
  outputColumnName: string | null;
};

export type FileSplitChoice = {
  kind: 'source' | 'output';
  columnName: string;
  keepColumn: boolean;
};

export type GroupValuesResult =
  | {
      values: string[];
      outputColumnName: string | null;
      canKeepColumn: boolean;
    }
  | { error: string };

export function groupValuesForSplit(input: {
  choice: FileSplitChoice;
  sourceHeaders: string[];
  sourceRows: string[][];
  outputHeaders: string[];
  outputRows: string[][];
}): GroupValuesResult {
  if (input.choice.kind === 'source') {
    const sourceIndex = input.sourceHeaders.indexOf(input.choice.columnName);
    if (sourceIndex === -1) {
      return { error: `No source column named "${input.choice.columnName}".` };
    }
    const outputIndex = input.outputHeaders.indexOf(input.choice.columnName);
    return {
      values: input.sourceRows.map((row) => row[sourceIndex] ?? ''),
      outputColumnName: outputIndex === -1 ? null : input.choice.columnName,
      canKeepColumn: outputIndex !== -1,
    };
  }

  const outputIndex = input.outputHeaders.indexOf(input.choice.columnName);
  if (outputIndex === -1) {
    return { error: `No output column named "${input.choice.columnName}".` };
  }
  return {
    values: input.outputRows.map((row) => row[outputIndex] ?? ''),
    outputColumnName: input.choice.columnName,
    canKeepColumn: true,
  };
}

export function restoreFileSplit(
  saved: FileSplitChoice | undefined,
  sourceHeaders: string[],
  outputHeaders: string[],
): { choice: FileSplitChoice | null; warning: string | null } {
  if (!saved) return { choice: null, warning: null };
  const names = saved.kind === 'source' ? sourceHeaders : outputHeaders;
  if (!names.includes(saved.columnName)) {
    return {
      choice: null,
      warning: `No ${saved.kind} column named "${saved.columnName}" for the file split.`,
    };
  }
  const canKeep =
    saved.kind === 'output' || outputHeaders.includes(saved.columnName);
  return {
    choice: {
      kind: saved.kind,
      columnName: saved.columnName,
      keepColumn: canKeep ? saved.keepColumn : false,
    },
    warning: null,
  };
}

const UNSAFE_FILENAME = /[\\/:*?"<>|\u0000-\u001f]/g;

export function splitZipFilename(baseName: string): string {
  return `${baseName}.transformed.split.zip`;
}

export function splitFilenameLabel(value: string): string {
  const cleaned = value.replace(UNSAFE_FILENAME, '_').replace(/[. ]+$/g, '');
  return cleaned === '' ? 'blank' : cleaned;
}

export function splitTransformedFile(
  input: SplitTransformedFileInput,
): SplitFileGroup[] {
  const order: string[] = [];
  const rowsByValue = new Map<string, string[][]>();

  input.rows.forEach((row, index) => {
    const value = input.groupValues[index] ?? '';
    const existing = rowsByValue.get(value);
    if (existing) {
      existing.push(row);
      return;
    }
    order.push(value);
    rowsByValue.set(value, [row]);
  });

  const dropIndex =
    !input.keepColumn && input.outputColumnName !== null
      ? input.headers.indexOf(input.outputColumnName)
      : -1;
  const headers =
    dropIndex === -1
      ? input.headers
      : input.headers.filter((_, index) => index !== dropIndex);

  const usedNames = new Set<string>();

  return order.map((value) => {
    const grouped = rowsByValue.get(value) ?? [];
    const rows =
      dropIndex === -1
        ? grouped
        : grouped.map((row) => row.filter((_, index) => index !== dropIndex));
    const filename = uniqueSplitFilename(
      input.baseName,
      splitFilenameLabel(value),
      usedNames,
    );
    return {
      value,
      rowCount: grouped.length,
      filename,
      headers,
      rows,
    };
  });
}

function uniqueSplitFilename(
  baseName: string,
  label: string,
  usedNames: Set<string>,
): string {
  const stem = `${baseName}.transformed.${label}`;
  let filename = `${stem}.csv`;
  let suffix = 2;
  while (usedNames.has(filename)) {
    filename = `${stem}_${suffix}.csv`;
    suffix += 1;
  }
  usedNames.add(filename);
  return filename;
}
