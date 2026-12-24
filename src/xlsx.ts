import { readSheet, type CellValue } from 'read-excel-file/universal';

import { serializeCsv } from './csv';
import type { Delimiter } from './types';

export async function xlsxToCsv(
  data: ArrayBuffer | Uint8Array,
  delimiter: Delimiter = ',',
): Promise<string> {
  const rows = await readSheet(data);
  if (rows.length === 0) return '';
  const table = rows.map((row) => row.map(cellToString));
  return serializeCsv(table[0], table.slice(1), delimiter).replace(/^\uFEFF/, '');
}

function cellToString(value: CellValue | null): string {
  if (value == null) return '';
  if (value instanceof Date) return formatDate(value);
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  return String(value);
}

function formatDate(value: Date): string {
  const year = String(value.getUTCFullYear()).padStart(4, '0');
  const month = String(value.getUTCMonth() + 1).padStart(2, '0');
  const day = String(value.getUTCDate()).padStart(2, '0');
  const hours = value.getUTCHours();
  const minutes = value.getUTCMinutes();
  const seconds = value.getUTCSeconds();
  if (hours === 0 && minutes === 0 && seconds === 0) {
    return `${year}-${month}-${day}`;
  }
  return `${year}-${month}-${day} ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}
