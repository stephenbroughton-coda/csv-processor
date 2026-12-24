import type { SourceFile } from './sources';
import type { Delimiter } from './types';
import { xlsxToCsv } from './xlsx';

const XLSX_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export async function readSourceFile(
  file: File,
  delimiter: Delimiter = ',',
): Promise<SourceFile | { error: string }> {
  if (isXlsxFile(file)) {
    try {
      const text = await xlsxToCsv(await file.arrayBuffer(), delimiter);
      return { name: file.name, text };
    } catch {
      return { error: `${file.name} could not be read as an Excel workbook.` };
    }
  }

  let text: string;
  try {
    text = await file.text();
  } catch {
    return { error: `Could not read ${file.name}.` };
  }
  if (text.includes('\u0000')) {
    return { error: `${file.name} does not look like a text CSV.` };
  }
  return { name: file.name, text };
}

function isXlsxFile(file: File): boolean {
  return file.name.toLowerCase().endsWith('.xlsx') || file.type === XLSX_TYPE;
}
