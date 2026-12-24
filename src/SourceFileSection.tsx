import { useState } from 'react';

import { delimiterLabel } from './csv';
import type { DelimiterChoice, SourceFiles } from './useSourceFiles';

type Props = {
  source: SourceFiles;
  onRemoveFile: (index: number) => void;
  onRemoveAll: () => void;
};

export function SourceFileSection({ source, onRemoveFile, onRemoveAll }: Props) {
  const [dragOver, setDragOver] = useState(false);
  const { files, parsed } = source;
  const loaded = parsed !== null;

  return (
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
          void source.addFiles(Array.from(event.dataTransfer.files));
        }}
      >
        <input
          type='file'
          multiple
          accept='.csv,text/csv,.tsv,text/tab-separated-values,.txt,text/plain,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          onChange={(event) => {
            const chosen = Array.from(event.target.files ?? []);
            event.target.value = '';
            void source.addFiles(chosen);
          }}
        />
        {loaded ? (
          <>
            <strong>Drop another CSV or XLSX file here to add its rows</strong>
            <span>
              It needs the same delimiter, number of columns, and headers as the
              loaded file. An XLSX file uses its first sheet.
            </span>
          </>
        ) : (
          <>
            <strong>Drop a CSV or XLSX file here, or click to choose a file</strong>
            <span>
              Comma, semicolon, tab, and pipe separators are detected here.
              An XLSX file is read from its first sheet. Several files with the
              same format are combined.
            </span>
          </>
        )}
      </label>

      {source.errors.length > 0 && (
        <div className='source-errors'>
          {source.errors.map((problem) => (
            <div key={problem} className='error-banner' role='alert'>
              {problem}
            </div>
          ))}
        </div>
      )}

      {parsed && (
        <>
          <dl className='ingest-summary'>
            <div>
              <dt>{files.length === 1 ? 'File' : 'Files'}</dt>
              <dd>{files.length === 1 ? files[0].name : files.length}</dd>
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
          {files.length > 1 && (
            <ul className='source-file-list'>
              {files.map((file, index) => (
                <li key={`${file.name}-${index}`}>
                  <span className='source-file-name'>{file.name}</span>
                  <span className='help-text'>
                    {parsed.rowCounts[index]}{' '}
                    {parsed.rowCounts[index] === 1 ? 'row' : 'rows'}
                  </span>
                  <button
                    type='button'
                    className='link-button'
                    onClick={() => onRemoveFile(index)}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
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
                value={source.delimiterChoice}
                onChange={(event) =>
                  source.setDelimiterChoice(event.target.value as DelimiterChoice)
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
                checked={source.hasHeader}
                onChange={(event) => source.setHasHeader(event.target.checked)}
              />
              First row is a header
              {files.length > 1 ? ' in every file' : ''}
            </label>
          </div>
          <div className='actions'>
            <button type='button' className='btn-secondary' onClick={onRemoveAll}>
              {files.length === 1 ? 'Remove file' : 'Remove all files'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
