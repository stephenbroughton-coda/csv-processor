import { useState } from 'react';

import {
  applyDateFormatChoice,
  dateFormatSelectValue,
} from './dateFormatChoice';
import { detectDatePattern, formatDateValue, patternError } from './dates';
import type { DateColumn } from './types';

const INPUT_PRESETS = [
  'YYYY-MM-DD',
  'MM/DD/YYYY',
  'DD/MM/YYYY',
  'YYYY-MM-DD HH:mm:ss',
  'YYYY-MM-DDTHH:mm:ss',
  'DD MMM YYYY',
];

const OUTPUT_PRESETS = [
  'YYYY-MM-DD',
  'MM/DD/YYYY',
  'DD/MM/YYYY',
  'YYYY-MM-DD HH:mm:ss',
  'DD MMM YYYY',
  'MMMM D, YYYY',
];

function sourceOptionLabel(headers: string[], index: number): string {
  const name = headers[index] || `Column ${index + 1}`;
  const duplicates = headers.filter((header) => header === name).length > 1;
  return duplicates ? `${name} (column ${index + 1})` : name;
}

export function DateColumnEditor({
  column,
  headers,
  sourceValues,
  onChange,
}: {
  column: DateColumn;
  headers: string[];
  sourceValues: string[];
  onChange: (column: DateColumn) => void;
}) {
  const [inputCustomOpen, setInputCustomOpen] = useState(false);
  const [outputCustomOpen, setOutputCustomOpen] = useState(false);
  const inputSelect = dateFormatSelectValue(
    column.inputFormat,
    INPUT_PRESETS,
    true,
    inputCustomOpen,
  );
  const outputSelect = dateFormatSelectValue(
    column.outputFormat,
    OUTPUT_PRESETS,
    false,
    outputCustomOpen,
  );
  const detection =
    column.inputFormat === 'auto'
      ? detectDatePattern(sourceValues)
      : { pattern: column.inputFormat, ambiguous: false };
  const sample = sourceValues.find((value) => value.trim() !== '') ?? null;
  const sampleOutput =
    sample === null
      ? null
      : formatDateValue(
          sample,
          column.inputFormat,
          column.outputFormat,
          column.unparsed,
          column.fallback,
          detection.pattern,
        );
  const inputProblem =
    column.inputFormat === 'auto' ? null : patternError(column.inputFormat);
  const outputProblem = patternError(column.outputFormat);
  const sourceName = sourceOptionLabel(headers, column.sourceIndex);

  return (
    <div className='map-editor'>
      <p className='help-text map-help'>
        Dates from <strong>{sourceName}</strong> are written to{' '}
        <strong>{column.outputName.trim() || 'this column'}</strong> in the
        output pattern.
      </p>
      <div className='two-fields'>
        <div className='field'>
          <label htmlFor={`date-source-${column.id}`}>Source column</label>
          <select
            id={`date-source-${column.id}`}
            value={column.sourceIndex}
            onChange={(event) =>
              onChange({ ...column, sourceIndex: Number(event.target.value) })
            }
          >
            {headers.map((header, index) => (
              <option key={`${header}-${index}`} value={index}>
                {sourceOptionLabel(headers, index)}
              </option>
            ))}
          </select>
        </div>
        <div className='field'>
          <label htmlFor={`date-input-${column.id}`}>Input format</label>
          <select
            id={`date-input-${column.id}`}
            value={inputSelect}
            onChange={(event) => {
              const next = applyDateFormatChoice(
                column.inputFormat,
                event.target.value,
                detection.pattern,
              );
              setInputCustomOpen(next.customOpen);
              onChange({ ...column, inputFormat: next.format });
            }}
          >
            <option value='auto'>Detect from the values</option>
            {INPUT_PRESETS.map((pattern) => (
              <option key={pattern} value={pattern}>
                {pattern}
              </option>
            ))}
            <option value='custom'>Custom pattern</option>
          </select>
        </div>
      </div>
      {inputSelect === 'custom' && (
        <div className='field'>
          <label htmlFor={`date-input-pattern-${column.id}`}>
            Input pattern
          </label>
          <input
            id={`date-input-pattern-${column.id}`}
            value={column.inputFormat === 'auto' ? '' : column.inputFormat}
            autoComplete='off'
            spellCheck={false}
            placeholder='MM/DD/YYYY'
            onChange={(event) =>
              onChange({ ...column, inputFormat: event.target.value })
            }
          />
        </div>
      )}
      {column.inputFormat === 'auto' && detection.pattern && (
        <p className='help-text'>Detected {detection.pattern}.</p>
      )}
      {column.inputFormat === 'auto' && detection.ambiguous && (
        <div className='warn-banner' role='status'>
          These dates also match day/month/year. Choose MM/DD/YYYY or
          DD/MM/YYYY if the detected order is wrong.
        </div>
      )}
      {inputProblem && (
        <div className='error-banner' role='alert'>
          {inputProblem}
        </div>
      )}
      <div className='two-fields'>
        <div className='field'>
          <label htmlFor={`date-output-${column.id}`}>Output format</label>
          <select
            id={`date-output-${column.id}`}
            value={outputSelect}
            onChange={(event) => {
              const next = applyDateFormatChoice(
                column.outputFormat,
                event.target.value,
                null,
              );
              setOutputCustomOpen(next.customOpen);
              onChange({ ...column, outputFormat: next.format });
            }}
          >
            {OUTPUT_PRESETS.map((pattern) => (
              <option key={pattern} value={pattern}>
                {pattern}
              </option>
            ))}
            <option value='custom'>Custom pattern</option>
          </select>
        </div>
        <div className='field'>
          <label htmlFor={`date-unparsed-${column.id}`}>
            When a value is not a date
          </label>
          <select
            id={`date-unparsed-${column.id}`}
            value={column.unparsed}
            onChange={(event) =>
              onChange({
                ...column,
                unparsed: event.target.value as DateColumn['unparsed'],
              })
            }
          >
            <option value='keep'>Keep the original value</option>
            <option value='blank'>Leave the cell blank</option>
            <option value='fallback'>Use a fallback value</option>
          </select>
        </div>
      </div>
      {outputSelect === 'custom' && (
        <div className='field'>
          <label htmlFor={`date-output-pattern-${column.id}`}>
            Output pattern
          </label>
          <input
            id={`date-output-pattern-${column.id}`}
            value={column.outputFormat}
            autoComplete='off'
            spellCheck={false}
            placeholder='YYYY-MM-DD HH:mm:ss'
            onChange={(event) =>
              onChange({ ...column, outputFormat: event.target.value })
            }
          />
        </div>
      )}
      {column.unparsed === 'fallback' && (
        <div className='field'>
          <label htmlFor={`date-fallback-${column.id}`}>Fallback value</label>
          <input
            id={`date-fallback-${column.id}`}
            value={column.fallback}
            autoComplete='off'
            spellCheck={false}
            onChange={(event) =>
              onChange({ ...column, fallback: event.target.value })
            }
          />
        </div>
      )}
      {outputProblem && (
        <div className='error-banner' role='alert'>
          {outputProblem}
        </div>
      )}
      {sample !== null && sampleOutput !== null && (
        <p className='help-text'>
          First date: <code>{sample}</code> → <code>{sampleOutput}</code>
        </p>
      )}
      <p className='help-text'>
        Patterns use YYYY, YY, MM, M, DD, D, MMM, MMMM, HH, mm, and ss. Hours
        are 00–23. YY from 00–69 is 2000–2069, and 70–99 is 1970–1999.
      </p>
    </div>
  );
}
