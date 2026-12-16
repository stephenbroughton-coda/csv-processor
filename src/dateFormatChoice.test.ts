import { describe, expect, it } from 'vitest';

import {
  applyDateFormatChoice,
  dateFormatFieldOpen,
  dateFormatSelectValue,
} from './dateFormatChoice';

const PRESETS = ['YYYY-MM-DD', 'MM/DD/YYYY', 'DD/MM/YYYY'];

describe('applyDateFormatChoice', () => {
  it('keeps Custom selected when the pattern is still a preset', () => {
    const chosen = applyDateFormatChoice('YYYY-MM-DD', 'custom', null);

    expect(chosen).toEqual({ format: 'YYYY-MM-DD', customOpen: true });
    expect(
      dateFormatSelectValue(chosen.format, PRESETS, false, chosen.customOpen),
    ).toBe('custom');
    expect(
      dateFormatFieldOpen(chosen.format, PRESETS, false, chosen.customOpen),
    ).toBe(true);
  });

  it('opens Custom from detect and keeps the detected pattern editable', () => {
    const chosen = applyDateFormatChoice('auto', 'custom', 'MM/DD/YYYY');

    expect(chosen).toEqual({ format: 'MM/DD/YYYY', customOpen: true });
    expect(
      dateFormatSelectValue(chosen.format, PRESETS, true, chosen.customOpen),
    ).toBe('custom');
    expect(
      dateFormatFieldOpen(chosen.format, PRESETS, true, chosen.customOpen),
    ).toBe(true);
  });

  it('seeds YYYY-MM-DD when detect has no pattern', () => {
    expect(applyDateFormatChoice('auto', 'custom', null)).toEqual({
      format: 'YYYY-MM-DD',
      customOpen: true,
    });
  });

  it('closes the pattern field when a preset or detect is chosen', () => {
    expect(applyDateFormatChoice('DD.MM.YYYY', 'MM/DD/YYYY', null)).toEqual({
      format: 'MM/DD/YYYY',
      customOpen: false,
    });
    expect(applyDateFormatChoice('YYYY/MM/DD', 'auto', null)).toEqual({
      format: 'auto',
      customOpen: false,
    });
    expect(
      dateFormatFieldOpen('MM/DD/YYYY', PRESETS, true, false),
    ).toBe(false);
    expect(dateFormatSelectValue('auto', PRESETS, true, false)).toBe('auto');
  });

  it('shows the pattern field for a stored pattern that is not a preset', () => {
    expect(dateFormatFieldOpen('YYYY/MM/DD', PRESETS, true, false)).toBe(true);
    expect(dateFormatSelectValue('YYYY/MM/DD', PRESETS, true, false)).toBe(
      'custom',
    );
  });
});
