# CSV Processor

A local page for reshaping a CSV and turning the result into text, such as PostgreSQL `INSERT` statements. Parsing, mapping, and template rendering all happen in the browser. The file is not uploaded.

The built app is published at [https://stephenbroughton-coda.github.io/csv-processor/](https://stephenbroughton-coda.github.io/csv-processor/). Pushes to `main` rebuild and deploy that site.

## Getting started

```bash
cd tools/csv-processor
npm i
npm start
```

Vite serves the app at `http://localhost:5174`.

Other scripts:

- `npm test` — unit tests for parsing, column transforms, and templates.
- `npm run typecheck` — `tsc --noEmit`.
- `npm run build` — type-checks and writes the static bundle to `dist/`.

## How to use

1. Drop a CSV or XLSX file onto the page. An XLSX file is read from its first sheet, as if it were a CSV. The delimiter and header row are detected, and you can correct either one. Drop more CSV or XLSX files to add their rows. Each one needs the same delimiter, number of columns, and headers as the loaded file, or it is turned away with the reason.
2. Choose which source columns to list, or add them all. Reorder columns, rename them, or uncheck some to leave them out of the transformed file.
3. Add columns:
   - **UUID** writes a new id on every row. Those ids stay put until you regenerate them or load the file again.
   - **Standard value** writes the same text on every row.
   - **Mapped column** reads one or more source columns and replaces listed values. `1 -> A` maps a single column. `US | 1 -> A` maps the combination of two columns. Values that are not listed keep the original text unless you choose a blank or a fallback.
   - **Date column** reads a date from a source column and writes it in another pattern, such as `MM/DD/YYYY` to `YYYY-MM-DD`. Choose the input pattern, or leave it on detect. Patterns use `YYYY`, `YY`, `MM`, `DD`, `MMM` (`Jan`), `MMMM` (`January`), `HH`, `mm`, and `ss`. A value that is not a date stays as it is unless you choose a blank or a fallback.
   - **Split column** gives a percentage of rows one result and the rest another. The earlier rows in the file get the first result. Counts round to the nearest row, and a tie goes to the first share. **Two fixed values** writes the same pair of texts, across the whole file or inside each value of another column. **Two mappings** maps that column twice, and counts the percentage separately for each of its values. A value that is not listed keeps the original text unless you choose a blank or a fallback. The column it follows can be a mapped column, and it can be left out of the file.
4. **Export transformation** downloads the column setup and the template as JSON. **Import transformation** applies that file to the current CSV, or holds it until the next upload. Removing the files and uploading a new CSV also reapplies the current setup, matching columns by name. Columns the new file does not have are skipped. Columns that were not in the transformation are not listed.
5. Download or copy the transformed CSV. **Delimiter** defaults to the source separator. You can switch it to comma, semicolon, tab, or pipe. Split files use the same choice. The delimiter is saved with **Export transformation**.
6. Under **Split into files**, choose a source column or a transformed column. The preview lists each distinct value, including blanks, with a row count and filename such as `orders.transformed.West.csv`. Matching is exact, so `West` and `west` are separate files. **Keep this column in each file** is on by default; uncheck it to drop that column from every split file. A source column that is left out of the transformed file is already omitted. Download one file, or download every file as `orders.transformed.split.zip`. The split column and keep/drop choice are saved with **Export transformation**.
7. Under **Template**, use a preset or write your own. `{{rows}}` in the wrapper is replaced with every row. `{{sql:Column Name}}` inserts a quoted SQL string, and `{{Column Name}}` inserts the cell as-is. The template still uses every transformed row.
