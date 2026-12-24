import type { FileSplitChoice, SplitFileGroup } from './splitFiles';

type Props = {
  ready: boolean;
  sourceHeaders: string[];
  outputHeaders: string[];
  choice: FileSplitChoice | null;
  canKeepColumn: boolean;
  groups: SplitFileGroup[];
  zipName: string;
  onChoiceChange: (choice: FileSplitChoice | null) => void;
  onDownloadGroup: (group: SplitFileGroup) => void;
  onDownloadZip: () => void;
};

function choiceValue(choice: FileSplitChoice | null): string {
  return choice ? `${choice.kind}:${choice.columnName}` : '';
}

function parseChoiceValue(
  value: string,
  keepColumn: boolean,
): FileSplitChoice | null {
  if (value === '') return null;
  const separator = value.indexOf(':');
  const kind = value.slice(0, separator);
  const columnName = value.slice(separator + 1);
  if ((kind !== 'source' && kind !== 'output') || columnName === '') return null;
  return { kind, columnName, keepColumn };
}

export function SplitFilesSection({
  ready,
  sourceHeaders,
  outputHeaders,
  choice,
  canKeepColumn,
  groups,
  zipName,
  onChoiceChange,
  onDownloadGroup,
  onDownloadZip,
}: Props) {
  return (
    <section className='card'>
      <div className='section-title-row'>
        <h2>4. Split into files</h2>
        <div className='button-group'>
          <button
            type='button'
            className='btn-primary btn-sm'
            disabled={!ready || groups.length === 0}
            onClick={onDownloadZip}
          >
            Download ZIP
          </button>
        </div>
      </div>
      {!ready ? (
        <p className='empty-state'>
          Transform a CSV first, then split the result into one file per value.
        </p>
      ) : (
        <>
          <p className='bulk-paste-intro'>
            Group the transformed rows by one column and download a CSV for each
            value. Matching is exact, so <code>West</code> and <code>west</code>{' '}
            stay in separate files. Blank cells form their own group.
          </p>
          <div className='field'>
            <label htmlFor='file-split-column'>Split by</label>
            <select
              id='file-split-column'
              value={choiceValue(choice)}
              onChange={(event) =>
                onChoiceChange(
                  parseChoiceValue(event.target.value, choice?.keepColumn ?? true),
                )
              }
            >
              <option value=''>Choose a column</option>
              {sourceHeaders.length > 0 && (
                <optgroup label='Source columns'>
                  {sourceHeaders.map((header, index) => (
                    <option key={`source-${header}-${index}`} value={`source:${header}`}>
                      {header || `Column ${index + 1}`}
                    </option>
                  ))}
                </optgroup>
              )}
              {outputHeaders.length > 0 && (
                <optgroup label='Transformed columns'>
                  {outputHeaders.map((header, index) => (
                    <option key={`output-${header}-${index}`} value={`output:${header}`}>
                      {header || `Column ${index + 1}`}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
          <label className='checkbox-inline'>
            <input
              type='checkbox'
              checked={Boolean(choice?.keepColumn) && canKeepColumn}
              disabled={!choice || !canKeepColumn}
              onChange={(event) => {
                if (!choice) return;
                onChoiceChange({ ...choice, keepColumn: event.target.checked });
              }}
            />
            Keep this column in each file
          </label>
          <small className='help-text'>
            {choice && !canKeepColumn
              ? 'This source column is left out of the transformed file, so it is already omitted from each split.'
              : 'Uncheck to drop the split column from every file, since each file has one value.'}
          </small>
          {choice && groups.length === 0 ? (
            <p className='empty-state'>The transformed file has no rows to split.</p>
          ) : null}
          {groups.length > 0 && (
            <>
              <p className='help-text preview-note'>
                {groups.length} {groups.length === 1 ? 'file' : 'files'} in{' '}
                <code>{zipName}</code>.
              </p>
              <div className='table-wrap split-files-table'>
                <table>
                  <thead>
                    <tr>
                      <th>Value</th>
                      <th>Rows</th>
                      <th>File</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {groups.map((group) => (
                      <tr key={group.filename}>
                        <td title={group.value === '' ? '(blank)' : group.value}>
                          {group.value === '' ? '(blank)' : group.value}
                        </td>
                        <td>{group.rowCount}</td>
                        <td title={group.filename}>{group.filename}</td>
                        <td>
                          <button
                            type='button'
                            className='btn-secondary btn-sm'
                            onClick={() => onDownloadGroup(group)}
                          >
                            Download
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
