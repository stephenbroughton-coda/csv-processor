import { useState } from 'react';

import { applyValueMap, MAP_KEY_SEPARATOR, mapLookupKey, parseMappingText } from './columns';
import type { MappedColumn } from './types';

function sourceOptionLabel(headers: string[], index: number): string {
  const name = headers[index] || `Column ${index + 1}`;
  const duplicates = headers.filter((header) => header === name).length > 1;
  return duplicates ? `${name} (column ${index + 1})` : name;
}

export function MappedColumnEditor({
  column,
  headers,
  sampleRow,
  onChange,
}: {
  column: MappedColumn;
  headers: string[];
  sampleRow: string[] | null;
  onChange: (column: MappedColumn) => void;
}) {
  const [pasteText, setPasteText] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);
  const combined = column.sourceIndexes.length > 1;
  const sourceLabel = column.sourceIndexes
    .map((index) => sourceOptionLabel(headers, index))
    .join(MAP_KEY_SEPARATOR);
  const sample =
    sampleRow === null
      ? null
      : mapLookupKey(column.sourceIndexes.map((index) => sampleRow[index] ?? ''));
  const mappedSample =
    sample === null
      ? null
      : applyValueMap(sample, column.mappings, column.unmapped, column.fallback);
  const fromPlaceholder = combined ? 'US | 1' : '1';
  const pastePlaceholder = combined
    ? 'US | 1 -> A\nGB | 2 -> B'
    : '1 -> A\n2 -> B\n3 -> C';

  const moveSource = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= column.sourceIndexes.length) return;
    const sourceIndexes = column.sourceIndexes.slice();
    const [moved] = sourceIndexes.splice(index, 1);
    sourceIndexes.splice(target, 0, moved);
    onChange({ ...column, sourceIndexes });
  };

  const replaceFromPaste = () => {
    const parsed = parseMappingText(pasteText);
    if (parsed.mappings.length === 0) {
      setPasteError(
        parsed.errors[0] ?? 'Paste at least one line, such as 1 -> A.',
      );
      return;
    }
    onChange({ ...column, mappings: parsed.mappings });
    setPasteText('');
    setPasteError(parsed.errors.length > 0 ? parsed.errors.join(' ') : null);
  };

  return (
    <div className='map-editor'>
      <p className='help-text map-help'>
        Values from <strong>{sourceLabel}</strong> are written to{' '}
        <strong>{column.outputName.trim() || 'this column'}</strong>.{' '}
        {combined ? (
          <>
            A line like <code>US | 1 -&gt; A</code> matches those source cells
            in this order.
          </>
        ) : (
          <>
            A line like <code>1 -&gt; A</code> turns a cell of <code>1</code>{' '}
            into <code>A</code>.
          </>
        )}
      </p>
      <div className='field'>
        <label>Source columns</label>
        {column.sourceIndexes.map((sourceIndex, index) => (
          <div key={`${column.id}-source-${index}`} className='source-combo-row'>
            <select
              aria-label={`Source column ${index + 1}`}
              value={sourceIndex}
              onChange={(event) =>
                onChange({
                  ...column,
                  sourceIndexes: column.sourceIndexes.map((current, currentIndex) =>
                    currentIndex === index ? Number(event.target.value) : current,
                  ),
                })
              }
            >
              {headers.map((header, headerIndex) => (
                <option key={`${header}-${headerIndex}`} value={headerIndex}>
                  {sourceOptionLabel(headers, headerIndex)}
                </option>
              ))}
            </select>
            <button
              type='button'
              className='btn-secondary btn-sm'
              disabled={index === 0}
              onClick={() => moveSource(index, -1)}
            >
              Up
            </button>
            <button
              type='button'
              className='btn-secondary btn-sm'
              disabled={index === column.sourceIndexes.length - 1}
              onClick={() => moveSource(index, 1)}
            >
              Down
            </button>
            <button
              type='button'
              className='btn-secondary btn-sm'
              disabled={column.sourceIndexes.length === 1}
              onClick={() =>
                onChange({
                  ...column,
                  sourceIndexes: column.sourceIndexes.filter(
                    (_, currentIndex) => currentIndex !== index,
                  ),
                })
              }
            >
              Remove
            </button>
          </div>
        ))}
        <button
          type='button'
          className='btn-secondary btn-sm'
          onClick={() => {
            const unused = headers.findIndex(
              (_, index) => !column.sourceIndexes.includes(index),
            );
            onChange({
              ...column,
              sourceIndexes: [
                ...column.sourceIndexes,
                unused === -1 ? 0 : unused,
              ],
            });
          }}
        >
          Add source column
        </button>
      </div>
      <div className='field'>
          <label htmlFor={`unmapped-${column.id}`}>
            When a value is not listed
          </label>
          <select
            id={`unmapped-${column.id}`}
            value={column.unmapped}
            onChange={(event) =>
              onChange({
                ...column,
                unmapped: event.target.value as MappedColumn['unmapped'],
              })
            }
          >
            <option value='keep'>
              {combined ? 'Keep the combined values' : 'Keep the original value'}
            </option>
            <option value='blank'>Leave the cell blank</option>
            <option value='fallback'>Use a fallback value</option>
          </select>
      </div>
      {column.unmapped === 'fallback' && (
        <div className='field'>
          <label htmlFor={`fallback-${column.id}`}>Fallback value</label>
          <input
            id={`fallback-${column.id}`}
            value={column.fallback}
            autoComplete='off'
            spellCheck={false}
            onChange={(event) =>
              onChange({ ...column, fallback: event.target.value })
            }
          />
        </div>
      )}
      <div className='mapping-list'>
        {column.mappings.map((mapping, index) => (
          <div key={`${column.id}-${index}`} className='mapping-row'>
            <input
              aria-label={`Map from value ${index + 1}`}
              placeholder={fromPlaceholder}
              value={mapping.from}
              autoComplete='off'
              spellCheck={false}
              onChange={(event) =>
                onChange({
                  ...column,
                  mappings: column.mappings.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, from: event.target.value }
                      : item,
                  ),
                })
              }
            />
            <span aria-hidden='true'>→</span>
            <input
              aria-label={`Map to value ${index + 1}`}
              placeholder='A'
              value={mapping.to}
              autoComplete='off'
              spellCheck={false}
              onChange={(event) =>
                onChange({
                  ...column,
                  mappings: column.mappings.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, to: event.target.value }
                      : item,
                  ),
                })
              }
            />
            <button
              type='button'
              className='btn-secondary btn-sm'
              onClick={() =>
                onChange({
                  ...column,
                  mappings: column.mappings.filter(
                    (_, itemIndex) => itemIndex !== index,
                  ),
                })
              }
            >
              Remove
            </button>
          </div>
        ))}
      </div>
      <div className='map-actions'>
        <button
          type='button'
          className='btn-secondary btn-sm'
          onClick={() =>
            onChange({
              ...column,
              mappings: [...column.mappings, { from: '', to: '' }],
            })
          }
        >
          Add mapping
        </button>
      </div>
      {sample !== null && mappedSample !== null && (
        <p className='help-text'>
          First data row: <code>{sample === '' ? '(blank)' : sample}</code> →{' '}
          <code>{mappedSample === '' ? '(blank)' : mappedSample}</code>
        </p>
      )}
      <div className='field'>
        <label htmlFor={`paste-${column.id}`}>Paste mappings</label>
        <textarea
          id={`paste-${column.id}`}
          rows={4}
          spellCheck={false}
          placeholder={pastePlaceholder}
          value={pasteText}
          onChange={(event) => setPasteText(event.target.value)}
        />
        <small className='help-text'>
          One pair per line. Separate source values with <code> | </code> when
          this column reads more than one source. This replaces the mappings
          above.
        </small>
      </div>
      {pasteError && <div className='error-banner'>{pasteError}</div>}
      <div className='map-actions'>
        <button
          type='button'
          className='btn-secondary btn-sm'
          onClick={replaceFromPaste}
        >
          Replace mappings
        </button>
      </div>
    </div>
  );
}
