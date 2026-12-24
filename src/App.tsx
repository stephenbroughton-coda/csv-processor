import { useEffect, useMemo, useRef, useState } from 'react';

import { ColumnOrderInput } from './ColumnOrderInput';
import { ConfirmDialog } from './ConfirmDialog';
import { DateColumnEditor } from './DateColumnEditor';
import { MappedColumnEditor } from './MappedColumnEditor';
import { SourceFileSection } from './SourceFileSection';
import { SplitColumnEditor } from './SplitColumnEditor';
import { SplitFilesSection } from './SplitFilesSection';
import {
  addAllSourceColumns,
  addConstantColumn,
  addDateColumn,
  addMappedColumn,
  addSourceColumn,
  addSplitColumn,
  addUuidColumn,
  applyTransform,
  columnValues,
  moveColumnTo,
  reconcileColumns,
  removeColumn,
  validateColumns,
} from './columns';
import {
  delimiterLabel,
  resolveOutputDelimiter,
  serializeCsv,
  type OutputDelimiterChoice,
} from './csv';
import { applyRecipe, parseRecipe, toRecipe, type TransformationRecipe } from './recipe';
import {
  groupValuesForSplit,
  restoreFileSplit,
  splitTransformedFile,
  splitZipFilename,
  type FileSplitChoice,
} from './splitFiles';
import { buildZip } from './zip';
import type { CombinedSources } from './sources';
import {
  columnsMissingFromRowTemplate,
  postgresMultiRowInsert,
  postgresPerRowInsert,
  renderTemplate,
  resolveSeparator,
  wrapperMissingRows,
} from './template';
import type { ColumnSpec, SeparatorChoice, TemplateDraft } from './types';
import { useSourceFiles } from './useSourceFiles';

const PREVIEW_ROWS = 15;

function baseName(fileName: string): string {
  const trimmed = fileName.replace(/\.[^.]+$/, '');
  return trimmed || 'export';
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function downloadFile(filename: string, contents: string, mime: string) {
  downloadBlob(filename, new Blob([contents], { type: mime }));
}

function kindLabel(column: ColumnSpec): string {
  switch (column.kind) {
    case 'source':
      return 'Source';
    case 'uuid':
      return 'UUID';
    case 'constant':
      return 'Standard value';
    case 'mapped':
      return 'Mapped';
    case 'date':
      return 'Date';
    case 'split':
      return 'Split';
  }
}

function kindClass(column: ColumnSpec): string {
  switch (column.kind) {
    case 'source':
      return 'badge badge-source';
    case 'uuid':
      return 'badge';
    case 'constant':
      return 'badge badge-constant';
    case 'mapped':
      return 'badge badge-mapped';
    case 'date':
      return 'badge badge-date';
    case 'split':
      return 'badge badge-split';
  }
}

export function App() {
  const [columns, setColumns] = useState<ColumnSpec[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<string | null>(null);
  const [wrapper, setWrapper] = useState('');
  const [rowTemplate, setRowTemplate] = useState('');
  const [separator, setSeparator] = useState<SeparatorChoice>('newline');
  const [customSeparator, setCustomSeparator] = useState('');
  const [columnsInRowTemplateOrder, setColumnsInRowTemplateOrder] =
    useState(false);
  const [stagedRecipe, setStagedRecipe] = useState<TransformationRecipe | null>(
    null,
  );
  const [fileSplit, setFileSplit] = useState<FileSplitChoice | null>(null);
  const [outputDelimiter, setOutputDelimiter] =
    useState<OutputDelimiterChoice>('source');
  const [recipeWarnings, setRecipeWarnings] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const copyTimer = useRef<number | null>(null);
  const importInput = useRef<HTMLInputElement>(null);

  const applyFileSplit = (
    recipe: TransformationRecipe,
    headers: string[],
    dataRows: string[][],
    columns: ColumnSpec[],
    warnings: string[],
  ) => {
    const transformed = applyTransform(dataRows, columns);
    const restored = restoreFileSplit(
      recipe.fileSplit,
      headers,
      transformed.headers,
    );
    setFileSplit(restored.choice);
    setRecipeWarnings(
      restored.warning ? [...warnings, restored.warning] : warnings,
    );
  };

  const applyStagedRecipe = (table: CombinedSources) => {
    if (stagedRecipe) {
      const applied = applyRecipe(
        stagedRecipe,
        table.headers,
        table.dataRows.length,
      );
      setColumns(applied.columns);
      applyFileSplit(
        stagedRecipe,
        table.headers,
        table.dataRows,
        applied.columns,
        applied.warnings,
      );
      setOutputDelimiter(stagedRecipe.outputDelimiter ?? 'source');
      setNotice('Applied the imported transformation to this file.');
      setStagedRecipe(null);
    } else {
      setColumns([]);
      setFileSplit(null);
      setOutputDelimiter('source');
      setRecipeWarnings([]);
      setNotice(null);
    }
    setErrorMessage(null);
  };

  const source = useSourceFiles({ onFirstLoad: applyStagedRecipe });
  const { parsed, loadId, fileName } = source;

  useEffect(() => {
    if (!parsed) {
      setColumns((current) => (current.length === 0 ? current : []));
      setFileSplit(null);
      return;
    }
    setColumns((current) =>
      reconcileColumns(current, parsed.headers, parsed.dataRows.length),
    );
  }, [parsed, loadId]);

  const transformed = useMemo(() => {
    if (!parsed) return { headers: [] as string[], rows: [] as string[][] };
    return applyTransform(parsed.dataRows, columns);
  }, [parsed, columns]);

  const valuesById = useMemo(() => {
    if (!parsed) return new Map<string, string[]>();
    return columnValues(parsed.dataRows, columns);
  }, [parsed, columns]);

  const validation = useMemo(
    () => validateColumns(columns, parsed?.headers.length ?? 0),
    [columns, parsed],
  );

  useEffect(() => {
    if (!parsed || !fileSplit) return;
    const available =
      fileSplit.kind === 'source'
        ? parsed.headers.includes(fileSplit.columnName)
        : transformed.headers.includes(fileSplit.columnName);
    if (available) return;
    setFileSplit(null);
    setNotice(
      `The split column "${fileSplit.columnName}" is no longer available.`,
    );
  }, [parsed, fileSplit, transformed.headers]);

  const splitState = useMemo(() => {
    if (!parsed || !fileSplit || validation.errors.length > 0) {
      return {
        groups: [] as ReturnType<typeof splitTransformedFile>,
        canKeepColumn: false,
        error: null as string | null,
      };
    }
    const resolved = groupValuesForSplit({
      choice: fileSplit,
      sourceHeaders: parsed.headers,
      sourceRows: parsed.dataRows,
      outputHeaders: transformed.headers,
      outputRows: transformed.rows,
    });
    if ('error' in resolved) {
      return { groups: [], canKeepColumn: false, error: resolved.error };
    }
    return {
      groups: splitTransformedFile({
        baseName: baseName(fileName),
        headers: transformed.headers,
        rows: transformed.rows,
        groupValues: resolved.values,
        keepColumn: fileSplit.keepColumn && resolved.canKeepColumn,
        outputColumnName: resolved.outputColumnName,
      }),
      canKeepColumn: resolved.canKeepColumn,
      error: null,
    };
  }, [parsed, fileSplit, validation.errors.length, transformed, fileName]);

  const templatePreview = useMemo(() => {
    if (!parsed || validation.errors.length > 0) {
      return {
        text: '',
        unknown: [] as string[],
        missingFromRow: [] as string[],
        hiddenRows: 0,
      };
    }
    const rendered = renderTemplate({
      wrapper,
      rowTemplate,
      separator: resolveSeparator(separator, customSeparator),
      headers: transformed.headers,
      rows: transformed.rows.slice(0, PREVIEW_ROWS),
      columnsInRowTemplateOrder,
    });
    const missingFromRow =
      columnsInRowTemplateOrder &&
      (wrapper.trim() !== '' || rowTemplate.trim() !== '')
        ? columnsMissingFromRowTemplate(rowTemplate, transformed.headers)
        : [];
    return {
      ...rendered,
      missingFromRow,
      hiddenRows: Math.max(0, transformed.rows.length - PREVIEW_ROWS),
    };
  }, [
    parsed,
    validation.errors.length,
    wrapper,
    rowTemplate,
    separator,
    customSeparator,
    columnsInRowTemplateOrder,
    transformed,
  ]);

  const markCopied = (target: string) => {
    setCopiedTarget(target);
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopiedTarget(null), 2000);
  };

  const copyText = async (value: string, target: string) => {
    try {
      await navigator.clipboard.writeText(value);
      markCopied(target);
    } catch {
      setErrorMessage('The browser blocked clipboard access.');
    }
  };

  const templateDraft = (): TemplateDraft => ({
    wrapper,
    rowTemplate,
    separator,
    customSeparator,
    columnsInRowTemplateOrder,
  });

  const currentRecipe = (): TransformationRecipe | null => {
    if (parsed && columns.length > 0) {
      return toRecipe(
        columns,
        parsed.headers,
        templateDraft(),
        fileSplit,
        outputDelimiter,
      );
    }
    return stagedRecipe;
  };

  const clearFiles = () => {
    if (parsed && columns.length > 0) {
      setStagedRecipe(
        toRecipe(
          columns,
          parsed.headers,
          templateDraft(),
          fileSplit,
          outputDelimiter,
        ),
      );
    }
    source.clear();
    setColumns([]);
    setFileSplit(null);
    setErrorMessage(null);
  };

  const removeFile = (index: number) => {
    if (source.files.length === 1) clearFiles();
    else source.removeFile(index);
  };

  const canReset =
    source.files.length > 0 ||
    columns.length > 0 ||
    stagedRecipe !== null ||
    wrapper !== '' ||
    rowTemplate !== '' ||
    separator !== 'newline' ||
    customSeparator !== '' ||
    columnsInRowTemplateOrder ||
    source.delimiterChoice !== 'auto' ||
    !source.hasHeader ||
    notice !== null ||
    recipeWarnings.length > 0 ||
    fileSplit !== null ||
    outputDelimiter !== 'source';

  const resetWorkspace = () => {
    source.reset();
    setColumns([]);
    setErrorMessage(null);
    setCopiedTarget(null);
    setWrapper('');
    setRowTemplate('');
    setSeparator('newline');
    setCustomSeparator('');
    setColumnsInRowTemplateOrder(false);
    setStagedRecipe(null);
    setFileSplit(null);
    setOutputDelimiter('source');
    setRecipeWarnings([]);
    setNotice(null);
    setResetOpen(false);
  };

  const exportTransformation = () => {
    const recipe = currentRecipe();
    if (!recipe) return;
    downloadFile(
      `${baseName(fileName || 'transformation')}.transformation.json`,
      `${JSON.stringify(recipe, null, 2)}\n`,
      'application/json',
    );
  };

  const importTransformation = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(text);
      } catch {
        setErrorMessage('That file is not valid JSON.');
        return;
      }
      const result = parseRecipe(parsedJson);
      if ('error' in result) {
        setErrorMessage(result.error);
        return;
      }
      setWrapper(result.recipe.template.wrapper);
      setRowTemplate(result.recipe.template.rowTemplate);
      setSeparator(result.recipe.template.separator);
      setCustomSeparator(result.recipe.template.customSeparator);
      setColumnsInRowTemplateOrder(
        result.recipe.template.columnsInRowTemplateOrder ?? false,
      );
      setOutputDelimiter(result.recipe.outputDelimiter ?? 'source');
      setErrorMessage(null);
      if (!parsed || parsed.headers.length === 0) {
        setStagedRecipe(result.recipe);
        setRecipeWarnings([]);
        setNotice('Transformation imported. It will apply to the next file.');
        return;
      }
      const applied = applyRecipe(
        result.recipe,
        parsed.headers,
        parsed.dataRows.length,
      );
      setColumns(applied.columns);
      applyFileSplit(
        result.recipe,
        parsed.headers,
        parsed.dataRows,
        applied.columns,
        applied.warnings,
      );
      setStagedRecipe(null);
      setNotice('Applied the imported transformation to this file.');
    };
    reader.onerror = () => {
      setErrorMessage(`Could not read ${file.name}.`);
    };
    reader.readAsText(file);
  };

  const transformedDelimiter = parsed
    ? resolveOutputDelimiter(outputDelimiter, parsed.delimiter)
    : ',';

  const fullTemplate = () =>
    renderTemplate({
      wrapper,
      rowTemplate,
      separator: resolveSeparator(separator, customSeparator),
      headers: transformed.headers,
      rows: transformed.rows,
      columnsInRowTemplateOrder,
    });

  const canWriteFile = Boolean(parsed) && validation.errors.length === 0;
  const previewRows = transformed.rows.slice(0, PREVIEW_ROWS);

  return (
    <div className='container'>
      <header className='header'>
        <div>
          <h1>CSV Processor</h1>
          <p className='subtitle'>
            Upload a CSV or XLSX file, reshape the columns, and build a text
            template from the result. The file stays in this browser. Nothing is
            uploaded.
          </p>
        </div>
        <button
          type='button'
          className='btn-danger'
          disabled={!canReset}
          onClick={() => setResetOpen(true)}
        >
          Reset
        </button>
      </header>
      {resetOpen && (
        <ConfirmDialog
          title='Reset everything?'
          description='This removes the loaded files and all transformation configuration. Columns, mappings, the text template, and any imported transformation are discarded.'
          confirmLabel='Reset'
          onConfirm={resetWorkspace}
          onCancel={() => setResetOpen(false)}
        />
      )}

      {errorMessage && (
        <div className='error-banner' role='alert'>
          {errorMessage}
        </div>
      )}

      <SourceFileSection
        source={source}
        onRemoveFile={removeFile}
        onRemoveAll={clearFiles}
      />

      <section className='card'>
        <div className='section-title-row'>
          <h2>2. Columns</h2>
          <div className='button-group'>
            <button
              type='button'
              className='btn-secondary btn-sm'
              disabled={!stagedRecipe && (!parsed || columns.length === 0)}
              onClick={exportTransformation}
            >
              Export transformation
            </button>
            <button
              type='button'
              className='btn-secondary btn-sm'
              onClick={() => importInput.current?.click()}
            >
              Import transformation
            </button>
            <input
              ref={importInput}
              className='visually-hidden'
              type='file'
              accept='.json,application/json'
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) importTransformation(file);
              }}
            />
          </div>
        </div>
        {notice && (
          <div className='status-banner' role='status'>
            {notice}
          </div>
        )}
        {!parsed || parsed.headers.length === 0 ? (
          <p className='empty-state'>
            Upload a CSV or XLSX file to name, reorder, and extend its columns.
            An imported transformation applies to the next file.
          </p>
        ) : (
          <>
            <p className='bulk-paste-intro'>
              Choose the source columns to work with. Included columns are
              written in this order. Uncheck a column to leave it out of the
              transformed file. Mapped and date columns can read any source
              column, even one that is not listed. A mapped column reads one
              or more source columns and writes new values, so column{' '}
              <code>code</code> can become column <code>label</code> with{' '}
              <code>1</code> mapped to <code>A</code>. Several columns combine
              as <code>US | 1</code>. A date column rewrites a source date in
              another pattern. A split column gives the earlier rows one value
              and the rest another, either as two fixed values or as two
              mappings of another column. Removing the files and uploading a
              new file applies this setup by column name.
            </p>
            <div className='presets'>
              <span>Source columns</span>
              {parsed.headers.map((header, index) => {
                const listed = columns.find(
                  (column) =>
                    column.kind === 'source' && column.sourceIndex === index,
                );
                return (
                  <button
                    key={`${header}-${index}`}
                    type='button'
                    className={listed ? 'chip chip-selected' : 'chip'}
                    aria-pressed={Boolean(listed)}
                    onClick={() =>
                      setColumns((current) =>
                        listed
                          ? removeColumn(current, listed.id)
                          : addSourceColumn(current, parsed.headers, index),
                      )
                    }
                  >
                    {header || `Column ${index + 1}`}
                  </button>
                );
              })}
              <button
                type='button'
                className='btn-secondary btn-sm'
                disabled={parsed.headers.every((_, index) =>
                  columns.some(
                    (column) =>
                      column.kind === 'source' && column.sourceIndex === index,
                  ),
                )}
                onClick={() =>
                  setColumns((current) =>
                    addAllSourceColumns(current, parsed.headers),
                  )
                }
              >
                Add all
              </button>
            </div>
            {recipeWarnings.map((problem) => (
              <div key={problem} className='warn-banner' role='status'>
                {problem}
              </div>
            ))}
            {columns.length > 0 &&
              validation.errors.map((problem) => (
                <div key={problem} className='error-banner' role='alert'>
                  {problem}
                </div>
              ))}
            {validation.warnings.map((problem) => (
              <div key={problem} className='warn-banner' role='status'>
                {problem}
              </div>
            ))}
            {columns.length === 0 && (
              <p className='empty-state'>
                No columns yet. Choose source columns above, or add a column
                below.
              </p>
            )}
            <ul className='column-list'>
              {columns.map((column, index) => (
                <li key={column.id} className='column-item'>
                  <div className='column-main'>
                    <ColumnOrderInput
                      id={column.id}
                      position={index + 1}
                      count={columns.length}
                      columnName={column.outputName}
                      onMove={(position) =>
                        setColumns((current) =>
                          moveColumnTo(current, index, position - 1),
                        )
                      }
                    />
                    <label className='checkbox-inline include-toggle'>
                      <input
                        type='checkbox'
                        checked={column.included}
                        onChange={(event) =>
                          setColumns((current) =>
                            current.map((item) =>
                              item.id === column.id
                                ? { ...item, included: event.target.checked }
                                : item,
                            ),
                          )
                        }
                      />
                      Include
                    </label>
                    <div className='field output-name'>
                      <label htmlFor={`name-${column.id}`}>Output name</label>
                      <input
                        id={`name-${column.id}`}
                        value={column.outputName}
                        autoComplete='off'
                        spellCheck={false}
                        onChange={(event) =>
                          setColumns((current) =>
                            current.map((item) =>
                              item.id === column.id
                                ? { ...item, outputName: event.target.value }
                                : item,
                            ),
                          )
                        }
                      />
                    </div>
                    <div className='column-side'>
                      <span className={kindClass(column)}>{kindLabel(column)}</span>
                      {!column.included && (
                        <span className='badge badge-source'>Excluded</span>
                      )}
                      <button
                        type='button'
                        className='btn-danger btn-sm'
                        onClick={() =>
                          setColumns((current) =>
                            removeColumn(current, column.id),
                          )
                        }
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  {column.kind === 'source' && (
                    <div className='column-extra'>
                      <span className='help-text'>
                        Read from {column.sourceName}
                      </span>
                      <button
                        type='button'
                        className='link-button'
                        onClick={() =>
                          setColumns((current) =>
                            addMappedColumn(
                              current,
                              column.sourceIndex,
                              column.sourceName,
                              column.id,
                            ),
                          )
                        }
                      >
                        Map these values
                      </button>
                      <button
                        type='button'
                        className='link-button'
                        onClick={() =>
                          setColumns((current) =>
                            addDateColumn(
                              current,
                              column.sourceIndex,
                              column.sourceName,
                              column.id,
                            ),
                          )
                        }
                      >
                        Format these dates
                      </button>
                    </div>
                  )}

                  {column.kind === 'constant' && (
                    <div className='field column-extra-field'>
                      <label htmlFor={`value-${column.id}`}>Standard value</label>
                      <input
                        id={`value-${column.id}`}
                        value={column.value}
                        autoComplete='off'
                        spellCheck={false}
                        placeholder='Text written on every row'
                        onChange={(event) =>
                          setColumns((current) =>
                            current.map((item) =>
                              item.id === column.id && item.kind === 'constant'
                                ? { ...item, value: event.target.value }
                                : item,
                            ),
                          )
                        }
                      />
                      <small className='help-text'>
                        The same text is written on every row.
                      </small>
                    </div>
                  )}

                  {column.kind === 'uuid' && (
                    <div className='column-extra'>
                      <span className='help-text'>
                        Each row gets its own UUID. Loading a file, or changing
                        the header or delimiter, assigns new ones.
                      </span>
                      <button
                        type='button'
                        className='btn-secondary btn-sm'
                        onClick={() =>
                          setColumns((current) =>
                            current.map((item) =>
                              item.id === column.id && item.kind === 'uuid'
                                ? {
                                    ...item,
                                    values: Array.from(
                                      { length: parsed.dataRows.length },
                                      () => crypto.randomUUID(),
                                    ),
                                  }
                                : item,
                            ),
                          )
                        }
                      >
                        Regenerate UUIDs
                      </button>
                    </div>
                  )}

                  {column.kind === 'mapped' && (
                    <MappedColumnEditor
                      column={column}
                      headers={parsed.headers}
                      sampleRow={parsed.dataRows[0] ?? null}
                      onChange={(next) =>
                        setColumns((current) =>
                          current.map((item) =>
                            item.id === column.id ? next : item,
                          ),
                        )
                      }
                    />
                  )}

                  {column.kind === 'split' && (
                    <SplitColumnEditor
                      column={column}
                      columns={columns}
                      values={valuesById}
                      rowCount={parsed.dataRows.length}
                      onChange={(next) =>
                        setColumns((current) =>
                          current.map((item) =>
                            item.id === column.id ? next : item,
                          ),
                        )
                      }
                    />
                  )}

                  {column.kind === 'date' && (
                    <DateColumnEditor
                      column={column}
                      headers={parsed.headers}
                      sourceValues={parsed.dataRows.map(
                        (row) => row[column.sourceIndex] ?? '',
                      )}
                      onChange={(next) =>
                        setColumns((current) =>
                          current.map((item) =>
                            item.id === column.id ? next : item,
                          ),
                        )
                      }
                    />
                  )}
                </li>
              ))}
            </ul>
            <div className='actions button-group'>
              <button
                type='button'
                className='btn-secondary'
                onClick={() =>
                  setColumns((current) =>
                    addUuidColumn(current, parsed.dataRows.length),
                  )
                }
              >
                Add UUID column
              </button>
              <button
                type='button'
                className='btn-secondary'
                onClick={() =>
                  setColumns((current) => addConstantColumn(current))
                }
              >
                Add standard value
              </button>
              <button
                type='button'
                className='btn-secondary'
                onClick={() =>
                  setColumns((current) =>
                    addMappedColumn(
                      current,
                      0,
                      parsed.headers[0] ?? 'Column 1',
                    ),
                  )
                }
              >
                Add mapped column
              </button>
              <button
                type='button'
                className='btn-secondary'
                onClick={() =>
                  setColumns((current) =>
                    addDateColumn(
                      current,
                      0,
                      parsed.headers[0] ?? 'Column 1',
                    ),
                  )
                }
              >
                Add date column
              </button>
              <button
                type='button'
                className='btn-secondary'
                onClick={() =>
                  setColumns((current) => addSplitColumn(current))
                }
              >
                Add split column
              </button>
            </div>
          </>
        )}
      </section>

      <section className='card'>
        <div className='section-title-row'>
          <h2>3. Transformed file</h2>
          <div className='button-group'>
            <button
              type='button'
              className='btn-secondary btn-sm'
              disabled={!canWriteFile}
              onClick={() => {
                if (!parsed) return;
                const csv = serializeCsv(
                  transformed.headers,
                  transformed.rows,
                  transformedDelimiter,
                );
                void copyText(csv.replace(/^\uFEFF/, ''), 'csv');
              }}
            >
              {copiedTarget === 'csv' ? 'Copied!' : 'Copy CSV'}
            </button>
            <button
              type='button'
              className='btn-primary btn-sm'
              disabled={!canWriteFile}
              onClick={() => {
                if (!parsed) return;
                downloadFile(
                  `${baseName(fileName)}.transformed.csv`,
                  serializeCsv(
                    transformed.headers,
                    transformed.rows,
                    transformedDelimiter,
                  ),
                  'text/csv;charset=utf-8',
                );
              }}
            >
              Download CSV
            </button>
          </div>
        </div>
        {!parsed || parsed.headers.length === 0 ? (
          <p className='empty-state'>The transformed preview appears here.</p>
        ) : transformed.headers.length === 0 ? (
          <p className='empty-state'>
            Include at least one column in step 2 to preview the transformed
            file.
          </p>
        ) : (
          <>
            <p className='help-text preview-note'>
              {transformed.rows.length > PREVIEW_ROWS
                ? `Showing the first ${PREVIEW_ROWS} of ${transformed.rows.length} rows. Copy and download include every row.`
                : `${transformed.rows.length} data ${transformed.rows.length === 1 ? 'row' : 'rows'}.`}{' '}
              The download uses {delimiterLabel(transformedDelimiter)} separators.
            </p>
            <div className='field'>
              <label htmlFor='output-delimiter'>Delimiter</label>
              <select
                id='output-delimiter'
                value={outputDelimiter}
                onChange={(event) =>
                  setOutputDelimiter(event.target.value as OutputDelimiterChoice)
                }
              >
                <option value='source'>
                  Same as source ({delimiterLabel(parsed.delimiter)})
                </option>
                <option value='comma'>Comma</option>
                <option value='semicolon'>Semicolon</option>
                <option value='tab'>Tab</option>
                <option value='pipe'>Pipe</option>
              </select>
              <small className='help-text'>
                Used when you copy or download the transformed CSV, and for each
                split file.
              </small>
            </div>
            <div className='table-wrap'>
              <table>
                <thead>
                  <tr>
                    {transformed.headers.map((header, index) => (
                      <th key={`${header}-${index}`}>{header}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewRows.length === 0 ? (
                    <tr>
                      <td colSpan={Math.max(transformed.headers.length, 1)}>
                        The file has a header and no data rows.
                      </td>
                    </tr>
                  ) : (
                    previewRows.map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        {row.map((cell, cellIndex) => (
                          <td key={cellIndex} title={cell}>
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <SplitFilesSection
        ready={canWriteFile && transformed.headers.length > 0}
        sourceHeaders={parsed?.headers ?? []}
        outputHeaders={transformed.headers}
        choice={fileSplit}
        canKeepColumn={splitState.canKeepColumn}
        groups={splitState.groups}
        zipName={splitZipFilename(baseName(fileName || 'export'))}
        onChoiceChange={(next) => {
          if (!next || !parsed) {
            setFileSplit(next);
            return;
          }
          const resolved = groupValuesForSplit({
            choice: next,
            sourceHeaders: parsed.headers,
            sourceRows: parsed.dataRows,
            outputHeaders: transformed.headers,
            outputRows: transformed.rows,
          });
          if ('error' in resolved) {
            setFileSplit(null);
            return;
          }
          setFileSplit({
            ...next,
            keepColumn: resolved.canKeepColumn ? next.keepColumn : false,
          });
        }}
        onDownloadGroup={(group) => {
          if (!parsed) return;
          downloadFile(
            group.filename,
            serializeCsv(group.headers, group.rows, transformedDelimiter),
            'text/csv;charset=utf-8',
          );
        }}
        onDownloadZip={() => {
          if (!parsed) return;
          const zip = buildZip(
            splitState.groups.map((group) => ({
              name: group.filename,
              contents: serializeCsv(
                group.headers,
                group.rows,
                transformedDelimiter,
              ),
            })),
          );
          const bytes = new Uint8Array(zip.byteLength);
          bytes.set(zip);
          downloadBlob(
            splitZipFilename(baseName(fileName)),
            new Blob([bytes], { type: 'application/zip' }),
          );
        }}
      />
      {splitState.error && (
        <div className='error-banner' role='alert'>
          {splitState.error}
        </div>
      )}

      <section className='card'>
        <div className='section-title-row'>
          <h2>5. Template</h2>
          <div className='button-group'>
            <button
              type='button'
              className='btn-secondary btn-sm'
              disabled={!canWriteFile || templatePreview.text === ''}
              onClick={() => {
                const rendered = fullTemplate();
                void copyText(rendered.text, 'template');
              }}
            >
              {copiedTarget === 'template' ? 'Copied!' : 'Copy text'}
            </button>
            <button
              type='button'
              className='btn-primary btn-sm'
              disabled={!canWriteFile || templatePreview.text === ''}
              onClick={() => {
                const rendered = fullTemplate();
                downloadFile(
                  `${baseName(fileName)}.template.txt`,
                  rendered.text,
                  'text/plain;charset=utf-8',
                );
              }}
            >
              Download text
            </button>
          </div>
        </div>
        <p className='bulk-paste-intro'>
          Build a string from each transformed row. A PostgreSQL insert is the
          usual case: edit <code>table_name</code>, then copy or download the
          statements.
        </p>
        <div className='presets'>
          <span>Presets</span>
          <button
            type='button'
            className='chip'
            disabled={!canWriteFile}
            onClick={() => {
              const draft = postgresMultiRowInsert(transformed.headers);
              setWrapper(draft.wrapper);
              setRowTemplate(draft.rowTemplate);
              setSeparator(draft.separator);
              setCustomSeparator(draft.customSeparator);
            }}
          >
            PostgreSQL INSERT
          </button>
          <button
            type='button'
            className='chip'
            disabled={!canWriteFile}
            onClick={() => {
              const draft = postgresPerRowInsert(transformed.headers);
              setWrapper(draft.wrapper);
              setRowTemplate(draft.rowTemplate);
              setSeparator(draft.separator);
              setCustomSeparator(draft.customSeparator);
            }}
          >
            One INSERT per row
          </button>
        </div>
        <div className='field'>
          <label htmlFor='wrapper'>Wrapper</label>
          <textarea
            id='wrapper'
            rows={5}
            spellCheck={false}
            placeholder={'INSERT INTO table_name ({{$columns}})\nVALUES\n{{rows}};'}
            value={wrapper}
            onChange={(event) => setWrapper(event.target.value)}
          />
          <small className='help-text'>
            Leave this empty to output only the row template. Use{' '}
            <code>{'{{rows}}'}</code> where the joined rows should go.
          </small>
        </div>
        {wrapperMissingRows(wrapper) && (
          <div className='warn-banner' role='status'>
            The wrapper has no {'{{rows}}'} placeholder, so the row template is
            left out.
          </div>
        )}
        <div className='field'>
          <label htmlFor='row-template'>Row template</label>
          <textarea
            id='row-template'
            rows={3}
            spellCheck={false}
            placeholder='({{sql:column_name}})'
            value={rowTemplate}
            onChange={(event) => setRowTemplate(event.target.value)}
          />
        </div>
        <label className='checkbox-inline'>
          <input
            type='checkbox'
            checked={columnsInRowTemplateOrder}
            onChange={(event) =>
              setColumnsInRowTemplateOrder(event.target.checked)
            }
          />
          List <code>{'{{$columns}}'}</code> in row template order
        </label>
        <small className='help-text'>
          <code>{'{{$columns}}'}</code> then lists only the columns the row
          template uses, in the order they first appear.
        </small>
        <div className='field'>
          <label htmlFor='separator'>Between rows</label>
          <select
            id='separator'
            value={separator}
            onChange={(event) =>
              setSeparator(event.target.value as SeparatorChoice)
            }
          >
            <option value='newline'>New line</option>
            <option value='comma-newline'>Comma, then a new line</option>
            <option value='none'>Nothing</option>
            <option value='custom'>Custom text</option>
          </select>
        </div>
        {separator === 'custom' && (
          <div className='field'>
            <label htmlFor='custom-separator'>Delimiter</label>
            <input
              id='custom-separator'
              className='mono'
              spellCheck={false}
              placeholder=' | '
              value={customSeparator}
              onChange={(event) => setCustomSeparator(event.target.value)}
            />
            <small className='help-text'>
              Inserted between rows only, never before the first row or after
              the last. Write <code>\n</code> for a new line and <code>\t</code>{' '}
              for a tab.
            </small>
          </div>
        )}
        <ul className='placeholder-list'>
          <li>
            <code>{'{{Column Name}}'}</code> inserts the cell as-is.
          </li>
          <li>
            <code>{'{{sql:Column Name}}'}</code> inserts a quoted SQL string.
            A value of <code>O&apos;Brien</code> becomes <code>&apos;O&apos;&apos;Brien&apos;</code>.
          </li>
          <li>
            <code>{'{{$columns}}'}</code> inserts the output names as quoted
            identifiers.
          </li>
          <li>
            <code>{'{{$index}}'}</code> is the row number, starting at 1.{' '}
            <code>{'{{$index0}}'}</code> starts at 0.
          </li>
        </ul>
        {templatePreview.unknown.length > 0 && (
          <div className='warn-banner' role='status'>
            Unknown placeholder{templatePreview.unknown.length === 1 ? '' : 's'}:{' '}
            {templatePreview.unknown.join(', ')}.
          </div>
        )}
        {templatePreview.missingFromRow.length > 0 && (
          <div className='warn-banner' role='status'>
            Not in the row template, so left out of{' '}
            <code>{'{{$columns}}'}</code>:{' '}
            {templatePreview.missingFromRow.join(', ')}.
          </div>
        )}
        <div className='output-block'>
          <label htmlFor='template-output'>Result</label>
          <textarea
            id='template-output'
            readOnly
            rows={12}
            value={
              templatePreview.hiddenRows > 0
                ? `${templatePreview.text}\n\n[${templatePreview.hiddenRows} more rows omitted from this preview]`
                : templatePreview.text
            }
            placeholder='Choose a preset, or write a row template, to preview the result.'
          />
        </div>
      </section>
    </div>
  );
}
