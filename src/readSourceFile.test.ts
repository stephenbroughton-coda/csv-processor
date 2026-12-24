import { describe, expect, it } from 'vitest';

import { parseCsv } from './csv';
import { readSourceFile } from './readSourceFile';
import { buildZip } from './zip';

function xlsxFile(name: string, rows: string[][]): File {
  const sheetRows = rows
    .map((row, rowIndex) => {
      const cells = row
        .map((value, columnIndex) => {
          const ref = `${String.fromCharCode(65 + columnIndex)}${rowIndex + 1}`;
          return `<c r="${ref}" t="inlineStr"><is><t>${value}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    })
    .join('');
  const zip = buildZip([
    {
      name: '[Content_Types].xml',
      contents: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`,
    },
    {
      name: '_rels/.rels',
      contents: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    },
    {
      name: 'xl/workbook.xml',
      contents: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets>
</workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      contents: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`,
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      contents: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${sheetRows}</sheetData>
</worksheet>`,
    },
  ]);
  return new File([zip.slice()], name, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

describe('readSourceFile', () => {
  it('still reads a CSV as text', async () => {
    const file = new File(['name,email\nAda,ada@x\n'], 'orders.csv', {
      type: 'text/csv',
    });
    await expect(readSourceFile(file)).resolves.toEqual({
      name: 'orders.csv',
      text: 'name,email\nAda,ada@x\n',
    });
  });

  it('reads an XLSX file as CSV text', async () => {
    const result = await readSourceFile(
      xlsxFile('orders.xlsx', [
        ['name', 'email'],
        ['Ada', 'ada@x'],
      ]),
    );
    expect(result).toMatchObject({ name: 'orders.xlsx' });
    if ('error' in result) throw new Error(result.error);
    expect(parseCsv(result.text, ',')).toEqual([
      ['name', 'email'],
      ['Ada', 'ada@x'],
    ]);
  });

  it('turns away an unreadable XLSX file', async () => {
    const file = new File(['not a workbook'], 'broken.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    await expect(readSourceFile(file)).resolves.toEqual({
      error: 'broken.xlsx could not be read as an Excel workbook.',
    });
  });
});
