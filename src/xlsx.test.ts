import { describe, expect, it } from 'vitest';

import { parseCsv } from './csv';
import { buildZip } from './zip';
import { xlsxToCsv } from './xlsx';

function workbook(sheets: { name: string; rows: string[][] }[]): Uint8Array {
  const sheetOverrides = sheets
    .map(
      (_, index) =>
        `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join('');
  const workbookSheets = sheets
    .map(
      (sheet, index) =>
        `<sheet name="${sheet.name}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`,
    )
    .join('');
  const workbookRels = sheets
    .map(
      (_, index) =>
        `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
    )
    .join('');

  const files = [
    {
      name: '[Content_Types].xml',
      contents: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheetOverrides}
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
  <sheets>${workbookSheets}</sheets>
</workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      contents: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${workbookRels}
  <Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    },
    {
      name: 'xl/styles.xml',
      contents: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>
  <fills count="1"><fill><patternFill patternType="none"/></fill></fills>
  <borders count="1"><border/></borders>
  <cellStyleXfs count="1"><xf/></cellStyleXfs>
  <cellXfs count="2">
    <xf/>
    <xf numFmtId="14" applyNumberFormat="1"/>
  </cellXfs>
</styleSheet>`,
    },
    ...sheets.map((sheet, index) => ({
      name: `xl/worksheets/sheet${index + 1}.xml`,
      contents: worksheetXml(sheet.rows),
    })),
  ];

  return buildZip(files);
}

function worksheetXml(rows: string[][]): string {
  const body = rows
    .map((row, rowIndex) => {
      const cells = row
        .map((value, columnIndex) => cellXml(value, rowIndex + 1, columnIndex))
        .join('');
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${body}</sheetData>
</worksheet>`;
}

function cellXml(value: string, row: number, columnIndex: number): string {
  const ref = `${columnName(columnIndex)}${row}`;
  if (value.startsWith('date:')) {
    return `<c r="${ref}" s="1"><v>${value.slice(5)}</v></c>`;
  }
  if (/^-?\d+(\.\d+)?$/.test(value)) {
    return `<c r="${ref}"><v>${value}</v></c>`;
  }
  return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`;
}

function columnName(index: number): string {
  let name = '';
  let current = index + 1;
  while (current > 0) {
    const remainder = (current - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    current = Math.floor((current - 1) / 26);
  }
  return name;
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

describe('xlsxToCsv', () => {
  it('reads the first sheet as CSV text', async () => {
    const csv = await xlsxToCsv(
      workbook([
        {
          name: 'Orders',
          rows: [
            ['name', 'email'],
            ['Ada', 'ada@x'],
          ],
        },
      ]),
    );
    expect(parseCsv(csv, ',')).toEqual([
      ['name', 'email'],
      ['Ada', 'ada@x'],
    ]);
  });

  it('ignores later sheets', async () => {
    const csv = await xlsxToCsv(
      workbook([
        {
          name: 'First',
          rows: [
            ['name', 'email'],
            ['Ada', 'ada@x'],
          ],
        },
        {
          name: 'Second',
          rows: [
            ['name', 'email'],
            ['Grace', 'grace@x'],
          ],
        },
      ]),
    );
    expect(parseCsv(csv, ',')).toEqual([
      ['name', 'email'],
      ['Ada', 'ada@x'],
    ]);
  });

  it('quotes cells that contain the delimiter', async () => {
    const csv = await xlsxToCsv(
      workbook([
        {
          name: 'Notes',
          rows: [
            ['name', 'note'],
            ['Ada', 'say hi, friend'],
          ],
        },
      ]),
    );
    expect(parseCsv(csv, ',')).toEqual([
      ['name', 'note'],
      ['Ada', 'say hi, friend'],
    ]);
  });

  it('writes date cells as readable dates', async () => {
    const csv = await xlsxToCsv(
      workbook([
        {
          name: 'Dates',
          rows: [
            ['name', 'started'],
            ['Ada', 'date:45306'],
          ],
        },
      ]),
    );
    expect(parseCsv(csv, ',')).toEqual([
      ['name', 'started'],
      ['Ada', '2024-01-15'],
    ]);
  });

  it('uses the requested delimiter', async () => {
    const csv = await xlsxToCsv(
      workbook([
        {
          name: 'Orders',
          rows: [
            ['name', 'email'],
            ['Ada', 'ada@x'],
          ],
        },
      ]),
      ';',
    );
    expect(parseCsv(csv, ';')).toEqual([
      ['name', 'email'],
      ['Ada', 'ada@x'],
    ]);
  });
});
