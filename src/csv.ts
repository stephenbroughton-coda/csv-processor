import { DELIMITERS, type Delimiter } from './types';

export const OUTPUT_DELIMITER_CHOICES = [
  'source',
  'comma',
  'semicolon',
  'tab',
  'pipe',
] as const;

export type OutputDelimiterChoice = (typeof OUTPUT_DELIMITER_CHOICES)[number];

const OUTPUT_DELIMITERS: Record<
  Exclude<OutputDelimiterChoice, 'source'>,
  Delimiter
> = {
  comma: ',',
  semicolon: ';',
  tab: '\t',
  pipe: '|',
};

export function resolveOutputDelimiter(
  choice: OutputDelimiterChoice,
  sourceDelimiter: Delimiter,
): Delimiter {
  return choice === 'source' ? sourceDelimiter : OUTPUT_DELIMITERS[choice];
}

export function delimiterLabel(delimiter: Delimiter): string {
  switch (delimiter) {
    case ',':
      return 'comma';
    case ';':
      return 'semicolon';
    case '\t':
      return 'tab';
    case '|':
      return 'pipe';
  }
}

function countDelimiter(line: string, delimiter: string): number {
  let count = 0;
  let inQuotes = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (inQuotes && line[index + 1] === '"') {
        index += 1;
        continue;
      }
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && char === delimiter) count += 1;
  }
  return count;
}

export function detectDelimiter(text: string): Delimiter {
  const sample = text.replace(/^\uFEFF/, '');
  const lines = sample
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '')
    .slice(0, 20);
  if (lines.length === 0) return ',';

  let best: Delimiter = ',';
  let bestScore = -1;
  for (const delimiter of DELIMITERS) {
    const counts = lines.map((line) => countDelimiter(line, delimiter));
    const first = counts[0] ?? 0;
    if (first === 0) continue;
    const consistent = counts.filter((count) => count === first).length;
    const score = first * 1000 + consistent;
    if (score > bestScore) {
      best = delimiter;
      bestScore = score;
    }
  }
  return best;
}

export function parseCsv(text: string, delimiter: string): string[][] {
  const input = text.replace(/^\uFEFF/, '');
  if (input.trim() === '') return [];

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (inQuotes) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index += 1;
          continue;
        }
        inQuotes = false;
        continue;
      }
      field += char;
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      continue;
    }
    if (char === delimiter) {
      row.push(field);
      field = '';
      continue;
    }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && input[index + 1] === '\n') index += 1;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
      continue;
    }
    field += char;
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

export function splitTable(
  rows: string[][],
  hasHeader: boolean,
): { headers: string[]; dataRows: string[][] } {
  if (rows.length === 0) return { headers: [], dataRows: [] };

  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const padded = rows.map((row) => {
    const copy = row.slice();
    while (copy.length < width) copy.push('');
    return copy;
  });

  if (!hasHeader) {
    return {
      headers: Array.from({ length: width }, (_, index) => `Column ${index + 1}`),
      dataRows: padded,
    };
  }

  return {
    headers: padded[0].map((cell, index) => cell.trim() || `Column ${index + 1}`),
    dataRows: padded.slice(1),
  };
}

function escapeField(value: string, delimiter: string): string {
  if (
    value.includes('"') ||
    value.includes('\n') ||
    value.includes('\r') ||
    value.includes(delimiter) ||
    value.startsWith(' ') ||
    value.endsWith(' ')
  ) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

export function serializeCsv(
  headers: string[],
  rows: string[][],
  delimiter: Delimiter,
): string {
  const lines = [headers, ...rows].map((row) =>
    row.map((cell) => escapeField(cell, delimiter)).join(delimiter),
  );
  return `\uFEFF${lines.join('\n')}\n`;
}
