import { describe, expect, it } from 'vitest';

import { applyTransform } from './columns';
import {
  detectDatePattern,
  formatDateColumn,
  parseDate,
  patternError,
} from './dates';
import type { ColumnSpec } from './types';

describe('parseDate', () => {
  it('reads month-first, day-first, and ISO values', () => {
    expect(parseDate('03/04/2024', 'MM/DD/YYYY')).toMatchObject({
      year: 2024,
      month: 3,
      day: 4,
    });
    expect(parseDate('03/04/2024', 'DD/MM/YYYY')).toMatchObject({
      year: 2024,
      month: 4,
      day: 3,
    });
    expect(parseDate('2024-03-04T15:04:05.123Z', 'YYYY-MM-DDTHH:mm:ss')).toMatchObject({
      year: 2024,
      month: 3,
      day: 4,
      hour: 15,
      minute: 4,
      second: 5,
    });
  });

  it('rejects a day that is not on the calendar', () => {
    expect(parseDate('02/29/2023', 'MM/DD/YYYY')).toBeNull();
    expect(parseDate('02/29/2024', 'MM/DD/YYYY')).toMatchObject({ day: 29 });
  });

  it('expands a two-digit year', () => {
    expect(parseDate('03/04/24', 'MM/DD/YY')?.year).toBe(2024);
    expect(parseDate('03/04/99', 'MM/DD/YY')?.year).toBe(1999);
  });
});

describe('formatDateColumn', () => {
  it('writes the requested pattern and leaves a blank cell blank', () => {
    expect(
      formatDateColumn(
        ['March 4, 2024', ''],
        'MMMM D, YYYY',
        'YYYY-MM-DD',
        'fallback',
        'missing',
      ),
    ).toEqual(['2024-03-04', '']);
  });

  it('uses the fallback when a value does not match', () => {
    expect(
      formatDateColumn(['nope'], 'YYYY-MM-DD', 'MM/DD/YYYY', 'fallback', 'missing'),
    ).toEqual(['missing']);
  });
});

describe('detectDatePattern', () => {
  it('prefers the format that fits values the other order cannot parse', () => {
    expect(detectDatePattern(['13/04/2024', '03/04/2024'])).toEqual({
      pattern: 'DD/MM/YYYY',
      ambiguous: false,
    });
  });

  it('marks month/day and day/month ties', () => {
    expect(detectDatePattern(['03/04/2024', '05/06/2024'])).toEqual({
      pattern: 'MM/DD/YYYY',
      ambiguous: true,
    });
  });
});

describe('patternError', () => {
  it('requires a year, or a month and a day', () => {
    expect(patternError('HH:mm')).toMatch(/year/);
    expect(patternError('YYYY-MM-DD')).toBeNull();
  });
});

describe('applyTransform dates', () => {
  it('formats a date column from the source values', () => {
    const columns: ColumnSpec[] = [
      {
        id: 'created',
        kind: 'date',
        sourceIndex: 0,
        outputName: 'created',
        included: true,
        inputFormat: 'MM/DD/YYYY',
        outputFormat: 'YYYY-MM-DD',
        unparsed: 'keep',
        fallback: '',
      },
    ];
    expect(applyTransform([['03/04/2024'], ['nope']], columns)).toEqual({
      headers: ['created'],
      rows: [['2024-03-04'], ['nope']],
    });
  });
});
