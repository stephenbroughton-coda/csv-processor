import { useState } from 'react';

import { parseMappingText, splitPreview } from './columns';
import type { ColumnSpec, SplitColumn, ValueMapping } from './types';

export function SplitColumnEditor({
  column,
  columns,
  values,
  rowCount,
  onChange,
}: {
  column: SplitColumn;
  columns: ColumnSpec[];
  values: Map<string, string[]>;
  rowCount: number;
  onChange: (column: SplitColumn) => void;
}) {
  const others = columns.filter((item) => item.id !== column.id);
  const preview = splitPreview(column, values, rowCount);

  return (
    <div className='column-extra-field'>
      <p className='help-text map-help'>
        {column.mode === 'mapped' ? (
          <>
            Each value of the chosen column is mapped twice. The earlier rows
            of that value use the first mapping. The rest use the second. The
            percentage is the same for every value.
          </>
        ) : (
          <>
            The earlier rows get the first value. The rest get the second.
            Choose a column to count that share inside each of its values.
          </>
        )}
      </p>
      <div className='two-fields'>
        <div className='field'>
          <label htmlFor={`split-mode-${column.id}`}>Split</label>
          <select
            id={`split-mode-${column.id}`}
            value={column.mode}
            onChange={(event) =>
              onChange({
                ...column,
                mode: event.target.value === 'mapped' ? 'mapped' : 'fixed',
              })
            }
          >
            <option value='fixed'>Two fixed values</option>
            <option value='mapped'>Two mappings</option>
          </select>
        </div>
        <div className='field'>
          <label htmlFor={`split-percent-${column.id}`}>First share (%)</label>
          <input
            id={`split-percent-${column.id}`}
            type='number'
            min={0}
            max={100}
            step={1}
            value={column.percent}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (!Number.isFinite(next)) return;
              onChange({
                ...column,
                percent: Math.min(100, Math.max(0, Math.round(next))),
              });
            }}
          />
        </div>
      </div>
      {column.mode === 'fixed' ? (
        <>
          <div className='two-fields'>
            <div className='field'>
              <label htmlFor={`split-first-${column.id}`}>First value</label>
              <input
                id={`split-first-${column.id}`}
                value={column.firstValue}
                autoComplete='off'
                spellCheck={false}
                placeholder='D1'
                onChange={(event) =>
                  onChange({ ...column, firstValue: event.target.value })
                }
              />
            </div>
            <div className='field'>
              <label htmlFor={`split-second-${column.id}`}>
                Remaining rows
              </label>
              <input
                id={`split-second-${column.id}`}
                value={column.secondValue}
                autoComplete='off'
                spellCheck={false}
                placeholder='D2'
                onChange={(event) =>
                  onChange({ ...column, secondValue: event.target.value })
                }
              />
            </div>
          </div>
          <div className='field'>
            <label htmlFor={`split-group-${column.id}`}>Count the share within</label>
            <select
              id={`split-group-${column.id}`}
              value={column.groupColumnId}
              onChange={(event) =>
                onChange({ ...column, groupColumnId: event.target.value })
              }
            >
              <option value=''>The whole file</option>
              {others.map((item) => (
                <option key={item.id} value={item.id}>
                  {columnOptionLabel(item)}
                </option>
              ))}
            </select>
          </div>
        </>
      ) : (
        <>
          <div className='field'>
            <label htmlFor={`split-source-${column.id}`}>Map from</label>
            <select
              id={`split-source-${column.id}`}
              value={column.sourceColumnId}
              onChange={(event) =>
                onChange({ ...column, sourceColumnId: event.target.value })
              }
            >
              <option value=''>Choose a column</option>
              {others.map((item) => (
                <option key={item.id} value={item.id}>
                  {columnOptionLabel(item)}
                </option>
              ))}
            </select>
          </div>
          <MappingList
            title='First mapping'
            columnId={column.id}
            which='first'
            mappings={column.firstMappings}
            onChange={(firstMappings) => onChange({ ...column, firstMappings })}
          />
          <MappingList
            title='Second mapping'
            columnId={column.id}
            which='second'
            mappings={column.secondMappings}
            onChange={(secondMappings) => onChange({ ...column, secondMappings })}
          />
          <div className='field'>
            <label htmlFor={`split-unmapped-${column.id}`}>
              When a value is not listed
            </label>
            <select
              id={`split-unmapped-${column.id}`}
              value={column.unmapped}
              onChange={(event) =>
                onChange({
                  ...column,
                  unmapped: event.target.value as SplitColumn['unmapped'],
                })
              }
            >
              <option value='keep'>Keep the original value</option>
              <option value='blank'>Leave the cell blank</option>
              <option value='fallback'>Use a fallback value</option>
            </select>
          </div>
          {column.unmapped === 'fallback' && (
            <div className='field'>
              <label htmlFor={`split-fallback-${column.id}`}>Fallback value</label>
              <input
                id={`split-fallback-${column.id}`}
                value={column.fallback}
                autoComplete='off'
                spellCheck={false}
                onChange={(event) =>
                  onChange({ ...column, fallback: event.target.value })
                }
              />
            </div>
          )}
        </>
      )}
      <ul className='split-summary'>
        {preview.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <small className='help-text'>
        Counts are rounded to the nearest row. A tie goes to the first share.
        Rows are taken in file order.
      </small>
    </div>
  );
}

function columnOptionLabel(column: ColumnSpec): string {
  const name = column.outputName.trim() || 'Untitled';
  return `${name} (${column.kind})`;
}

function MappingList({
  title,
  columnId,
  which,
  mappings,
  onChange,
}: {
  title: string;
  columnId: string;
  which: 'first' | 'second';
  mappings: ValueMapping[];
  onChange: (mappings: ValueMapping[]) => void;
}) {
  const [pasteText, setPasteText] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);

  const replaceFromPaste = () => {
    const parsed = parseMappingText(pasteText);
    if (parsed.mappings.length === 0) {
      setPasteError(parsed.errors[0] ?? 'Paste at least one line, such as 1 -> A.');
      return;
    }
    setPasteError(parsed.errors[0] ?? null);
    onChange(parsed.mappings);
    setPasteText('');
  };

  return (
    <div className='field'>
      <label>{title}</label>
      <div className='mapping-list'>
        {mappings.map((mapping, index) => (
          <div key={`${columnId}-${which}-${index}`} className='mapping-row'>
            <input
              aria-label={`${title} from ${index + 1}`}
              placeholder='1'
              value={mapping.from}
              autoComplete='off'
              spellCheck={false}
              onChange={(event) =>
                onChange(
                  mappings.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, from: event.target.value }
                      : item,
                  ),
                )
              }
            />
            <span aria-hidden='true'>→</span>
            <input
              aria-label={`${title} to ${index + 1}`}
              placeholder='A'
              value={mapping.to}
              autoComplete='off'
              spellCheck={false}
              onChange={(event) =>
                onChange(
                  mappings.map((item, itemIndex) =>
                    itemIndex === index ? { ...item, to: event.target.value } : item,
                  ),
                )
              }
            />
            <button
              type='button'
              className='btn-secondary btn-sm'
              onClick={() =>
                onChange(mappings.filter((_, itemIndex) => itemIndex !== index))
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
          onClick={() => onChange([...mappings, { from: '', to: '' }])}
        >
          Add mapping
        </button>
      </div>
      <label htmlFor={`split-paste-${which}-${columnId}`}>Paste {title.toLowerCase()}</label>
      <textarea
        id={`split-paste-${which}-${columnId}`}
        value={pasteText}
        placeholder={'1 -> A\n2 -> B'}
        spellCheck={false}
        onChange={(event) => {
          setPasteText(event.target.value);
          setPasteError(null);
        }}
      />
      <div className='map-actions'>
        <button type='button' className='btn-secondary btn-sm' onClick={replaceFromPaste}>
          Replace {title.toLowerCase()}
        </button>
      </div>
      {pasteError && <p className='inline-error'>{pasteError}</p>}
    </div>
  );
}
