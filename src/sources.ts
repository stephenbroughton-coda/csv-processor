import { delimiterLabel, detectDelimiter, parseCsv, splitTable } from './csv';
import type { Delimiter } from './types';

export type SourceFile = {
  name: string;
  text: string;
};

export type SourceFormat = {
  /** The delimiter detected in the first loaded file, compared against detection in new files. */
  detectedDelimiter: Delimiter;
  /** The delimiter in effect, which may be a manual override. */
  delimiter: Delimiter;
  hasHeader: boolean;
  headers: string[];
};

export type CombinedSources = {
  headers: string[];
  dataRows: string[][];
  /** Data rows contributed by each file, in file order. */
  rowCounts: number[];
};

const MAX_LISTED_HEADER_DIFFERENCES = 3;

export function combineSources(
  files: SourceFile[],
  delimiter: Delimiter,
  hasHeader: boolean,
): CombinedSources {
  const tables = files.map((file) =>
    splitTable(parseCsv(file.text, delimiter), hasHeader),
  );
  const width = tables.reduce(
    (max, table) => Math.max(max, table.headers.length),
    0,
  );
  const headers = (tables[0]?.headers ?? []).slice();
  while (headers.length < width) headers.push(`Column ${headers.length + 1}`);
  const dataRows = tables.flatMap((table) =>
    table.dataRows.map((row) => {
      const copy = row.slice();
      while (copy.length < width) copy.push('');
      return copy;
    }),
  );
  return {
    headers,
    dataRows,
    rowCounts: tables.map((table) => table.dataRows.length),
  };
}

/** Returns why the file cannot join the loaded files, or null when its format matches. */
export function sourceFormatProblem(
  format: SourceFormat,
  file: SourceFile,
): string | null {
  const rows = parseCsv(file.text, format.delimiter);
  if (rows.length === 0) return `${file.name} is empty.`;

  const detected = detectDelimiter(file.text);
  if (detected !== format.detectedDelimiter) {
    return `${file.name} uses ${delimiterLabel(detected)} delimiters, but the loaded file uses ${delimiterLabel(format.detectedDelimiter)} delimiters.`;
  }

  const table = splitTable(rows, format.hasHeader);
  if (table.headers.length !== format.headers.length) {
    return `${file.name} has ${table.headers.length} ${table.headers.length === 1 ? 'column' : 'columns'}, but the loaded file has ${format.headers.length}.`;
  }

  if (!format.hasHeader) return null;
  const differences = format.headers.flatMap((expected, index) => {
    const actual = table.headers[index];
    return actual === expected
      ? []
      : [`column ${index + 1} is "${actual}" instead of "${expected}"`];
  });
  if (differences.length === 0) return null;
  const listed = differences.slice(0, MAX_LISTED_HEADER_DIFFERENCES).join('; ');
  const more = differences.length - MAX_LISTED_HEADER_DIFFERENCES;
  return `${file.name} has different headers: ${listed}${more > 0 ? `; and ${more} more` : ''}.`;
}
