export type DateFormatChoice = {
  format: string;
  customOpen: boolean;
};

function storedChoice(
  format: string,
  presets: readonly string[],
  allowAuto: boolean,
): string {
  if (allowAuto && format === 'auto') return 'auto';
  if (presets.includes(format)) return format;
  return 'custom';
}

/** Dropdown change. Custom stays open even when the pattern text is still a preset. */
export function applyDateFormatChoice(
  format: string,
  selected: string,
  detected: string | null,
): DateFormatChoice {
  if (selected !== 'custom') {
    return { format: selected, customOpen: false };
  }
  return {
    format: format === 'auto' ? (detected ?? 'YYYY-MM-DD') : format,
    customOpen: true,
  };
}

export function dateFormatFieldOpen(
  format: string,
  presets: readonly string[],
  allowAuto: boolean,
  customOpen: boolean,
): boolean {
  return (
    customOpen || storedChoice(format, presets, allowAuto) === 'custom'
  );
}

export function dateFormatSelectValue(
  format: string,
  presets: readonly string[],
  allowAuto: boolean,
  customOpen: boolean,
): string {
  if (dateFormatFieldOpen(format, presets, allowAuto, customOpen)) {
    return 'custom';
  }
  return storedChoice(format, presets, allowAuto);
}
