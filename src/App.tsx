import { useEffect, useMemo, useRef, useState } from 'react';

import { ColumnOrderInput } from './ColumnOrderInput';
import { ConfirmDialog } from './ConfirmDialog';
import { DateColumnEditor } from './DateColumnEditor';
import { MappedColumnEditor } from './MappedColumnEditor';
import { SplitColumnEditor } from './SplitColumnEditor';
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
  detectDelimiter,
  parseCsv,
  serializeCsv,
  splitTable,
} from './csv';
import { applyRecipe, parseRecipe, toRecipe, type TransformationRecipe } from './recipe';
import {
  columnsMissingFromRowTemplate,
  postgresMultiRowInsert,
  postgresPerRowInsert,
  renderTemplate,
  resolveSeparator,
  wrapperMissingRows,
} from './template';
import type { ColumnSpec, Delimiter, SeparatorChoice, TemplateDraft } from './types';

const DELIMITER_CHOICES = {
  comma: ',',
  semicolon: ';',
  tab: '\t',
  pipe: '|',
} as const;

type DelimiterChoice = 'auto' | keyof typeof DELIMITER_CHOICES;

const PREVIEW_ROWS = 15;

function baseName(fileName: string): string {
  const trimmed = fileName.replace(/\.[^.]+$/, '');
  return trimmed || 'export';
}

function downloadFile(filename: string, contents: string, mime: string) {
  const blob = new Blob([contents], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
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
  const [sourceText, setSourceText] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [loadId, setLoadId] = useState(0);
  const [delimiterChoice, setDelimiterChoice] = useState<DelimiterChoice>('auto');
  const [hasHeader, setHasHeader] = useState(true);
  const [columns, setColumns] = useState<ColumnSpec[]>([]);
  const [dragOver, setDragOver] = useState(false);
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
  const [recipeWarnings, setRecipeWarnings] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const copyTimer = useRef<number | null>(null);
  const importInput = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => {
    if (sourceText === null) return null;
    const delimiter: Delimiter =
      delimiterChoice === 'auto'
        ? detectDelimiter(sourceText)
        : DELIMITER_CHOICES[delimiterChoice];
    const table = splitTable(parseCsv(sourceText, delimiter), hasHeader);
    return { delimiter, ...table };
  }, [sourceText, delimiterChoice, hasHeader]);

  useEffect(() => {
    if (!parsed) {
      setColumns((current) => (current.length === 0 ? current : []));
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

  const loadFile = (file: File) => {
    const previousColumns = columns;
    const previousHeaders = parsed?.headers ?? [];
    const previousTemplate = templateDraft();
    const staged = stagedRecipe;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (text.includes('\u0000')) {
        setErrorMessage(`${file.name} does not look like a text CSV.`);
        return;
      }
      const table = splitTable(parseCsv(text, detectDelimiter(text)), true);
      const recipe =
        staged ??
        (previousColumns.length > 0
          ? toRecipe(previousColumns, previousHeaders, previousTemplate)
          : null);
      if (recipe && table.headers.length > 0) {
        const applied = applyRecipe(
          recipe,
          table.headers,
          table.dataRows.length,
        );
        setColumns(applied.columns);
        setRecipeWarnings(applied.warnings);
        setNotice(
          staged
            ? 'Applied the imported transformation to this file.'
            : 'Applied the current transformation to this file.',
        );
        setStagedRecipe(null);
      } else {
        setColumns([]);
        setRecipeWarnings([]);
        setNotice(null);
      }
      setErrorMessage(null);
      setLoadId((current) => current + 1);
      setDelimiterChoice('auto');
      setHasHeader(true);
      setFileName(file.name);
      setSourceText(text);
    };
    reader.onerror = () => {
      setErrorMessage(`Could not read ${file.name}.`);
    };
    reader.readAsText(file);
  };

  const clearFile = () => {
    if (parsed && columns.length > 0) {
      setStagedRecipe(toRecipe(columns, parsed.headers, templateDraft()));
    }
    setSourceText(null);
    setFileName('');
    setColumns([]);
    setLoadId((current) => current + 1);
    setErrorMessage(null);
  };

  const canReset =
    sourceText !== null ||
    columns.length > 0 ||
    stagedRecipe !== null ||
    wrapper !== '' ||
    rowTemplate !== '' ||
    separator !== 'newline' ||
    customSeparator !== '' ||
    columnsInRowTemplateOrder ||
    delimiterChoice !== 'auto' ||
    !hasHeader ||
    notice !== null ||
    recipeWarnings.length > 0;

  const resetWorkspace = () => {
    setSourceText(null);
    setFileName('');
    setLoadId((current) => current + 1);
    setDelimiterChoice('auto');
    setHasHeader(true);
    setColumns([]);
    setDragOver(false);
    setErrorMessage(null);
    setCopiedTarget(null);
    setWrapper('');
    setRowTemplate('');
    setSeparator('newline');
    setCustomSeparator('');
    setColumnsInRowTemplateOrder(false);
    setStagedRecipe(null);
    setRecipeWarnings([]);
    setNotice(null);
    setResetOpen(false);
  };

  const exportTransformation = () => {
    const recipe =
      parsed && columns.length > 0
        ? toRecipe(columns, parsed.headers, templateDraft())
        : stagedRecipe;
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
      setErrorMessage(null);
      if (!parsed || parsed.headers.length === 0) {
        setStagedRecipe(result.recipe);
        setRecipeWarnings([]);
        setNotice('Transformation imported. It will apply to the next CSV.');
        return;
      }
      const applied = applyRecipe(
        result.recipe,
        parsed.headers,
        parsed.dataRows.length,
      );
      setColumns(applied.columns);
      setRecipeWarnings(applied.warnings);
      setStagedRecipe(null);
      setNotice('Applied the imported transformation to this file.');
    };
    reader.onerror = () => {
      setErrorMessage(`Could not read ${file.name}.`);
    };
    reader.readAsText(file);
  };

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
  const fileProblem =
    parsed && parsed.headers.length === 0
      ? 'That file has no columns to read.'
      : null;

  return (
    <div className='container'>
      <header className='header'>
        <div>
          <h1>CSV Processor</h1>
          <p className='subtitle'>
            Upload a CSV, reshape the columns, and build a text template from the
            result. The file stays in this browser. Nothing is uploaded.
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
          description='This removes the loaded file and all transformation configuration. Columns, mappings, the text template, and any imported transformation are discarded.'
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

      <section className='card'>
        <h2>1. Source file</h2>
        <label
          className={dragOver ? 'dropzone dragover' : 'dropzone'}
          onDragOver={(event) => {
            event.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragOver(false);
            const file = event.dataTransfer.files[0];
            if (file) loadFile(file);
          }}
        >
          <input
            type='file'
            accept='.csv,text/csv,.tsv,text/tab-separated-values,.txt,text/plain'
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) loadFile(file);
            }}
          />
          <strong>Drop a CSV here, or click to choose a file</strong>
          <span>Comma, semicolon, tab, and pipe separators are detected here.</span>
        </label>

        {parsed && parsed.headers.length > 0 && (
          <>
            <dl className='ingest-summary'>
              <div>
                <dt>File</dt>
                <dd>{fileName}</dd>
              </div>
              <div>
                <dt>Delimiter</dt>
                <dd>{delimiterLabel(parsed.delimiter)}</dd>
              </div>
              <div>
                <dt>Columns</dt>
                <dd>{parsed.headers.length}</dd>
              </div>
              <div>
                <dt>Data rows</dt>
                <dd>{parsed.dataRows.length}</dd>
              </div>
            </dl>
            <div className='presets'>
              {parsed.headers.map((header, index) => (
                <span key={`${header}-${index}`} className='chip chip-static'>
                  {header}
                </span>
              ))}
            </div>
            <div className='two-fields ingest-controls'>
              <div className='field'>
                <label htmlFor='delimiter'>Delimiter</label>
                <select
                  id='delimiter'
                  value={delimiterChoice}
                  onChange={(event) =>
                    setDelimiterChoice(event.target.value as DelimiterChoice)
                  }
                >
                  <option value='auto'>
                    Detected ({delimiterLabel(parsed.delimiter)})
                  </option>
                  <option value='comma'>Comma</option>
                  <option value='semicolon'>Semicolon</option>
                  <option value='tab'>Tab</option>
                  <option value='pipe'>Pipe</option>
                </select>
              </div>
              <label className='checkbox-inline header-toggle'>
                <input
                  type='checkbox'
                  checked={hasHeader}
                  onChange={(event) => setHasHeader(event.target.checked)}
                />
                First row is a header
              </label>
            </div>
            <div className='actions'>
              <button type='button' className='btn-secondary' onClick={clearFile}>
                Remove file
              </button>
            </div>
          </>
        )}
        {fileProblem && (
          <div className='error-banner' role='alert'>
            {fileProblem}
          </div>
        )}
      </section>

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
            Upload a CSV to name, reorder, and extend its columns. An imported
            transformation applies to the next file.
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
              mappings of another column. Uploading another CSV applies this
              setup by column name.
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
                  parsed.delimiter,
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
                    parsed.delimiter,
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
              The download uses {delimiterLabel(parsed.delimiter)} separators.
            </p>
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

      <section className='card'>
        <div className='section-title-row'>
          <h2>4. Template</h2>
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
