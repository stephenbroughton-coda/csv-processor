import type { UnmappedBehavior } from './types';

const MONTH_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const TOKEN =
  /^(YYYY|YY|MMMM|MMM|MM|M|DD|D|HH|mm|ss)/;

export const AUTO_DATE_PATTERNS = [
  'YYYY-MM-DDTHH:mm:ss',
  'YYYY-MM-DD HH:mm:ss',
  'YYYY-MM-DD HH:mm',
  'YYYY-MM-DD',
  'YYYY/MM/DD',
  'YYYY.MM.DD',
  'MM/DD/YYYY',
  'DD/MM/YYYY',
  'M/D/YYYY',
  'D/M/YYYY',
  'MM-DD-YYYY',
  'DD-MM-YYYY',
  'DD.MM.YYYY',
  'DD MMM YYYY',
  'D MMMM YYYY',
  'MMM D, YYYY',
  'MMMM D, YYYY',
] as const;

type DateParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

type PatternToken =
  | { type: 'token'; token: string }
  | { type: 'literal'; text: string };

export function tokenizePattern(pattern: string): PatternToken[] {
  const parts: PatternToken[] = [];
  let index = 0;
  let literal = '';
  while (index < pattern.length) {
    const match = TOKEN.exec(pattern.slice(index));
    if (match) {
      if (literal) {
        parts.push({ type: 'literal', text: literal });
        literal = '';
      }
      parts.push({ type: 'token', token: match[1] });
      index += match[1].length;
      continue;
    }
    literal += pattern[index];
    index += 1;
  }
  if (literal) parts.push({ type: 'literal', text: literal });
  return parts;
}

export function patternError(pattern: string): string | null {
  if (pattern.trim() === '') return 'Enter a pattern such as YYYY-MM-DD.';
  const tokens = tokenizePattern(pattern).flatMap((part) =>
    part.type === 'token' ? [part.token] : [],
  );
  if (tokens.length === 0) return 'Add a token such as YYYY, MM, or DD.';
  const hasYear = tokens.some((token) => token === 'YYYY' || token === 'YY');
  const hasMonth = tokens.some((token) =>
    ['M', 'MM', 'MMM', 'MMMM'].includes(token),
  );
  const hasDay = tokens.some((token) => token === 'D' || token === 'DD');
  if (!hasYear && !(hasMonth && hasDay)) {
    return 'Include a year, or both a month and a day.';
  }
  return null;
}

function escapeRegex(text: string): string {
  return text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
}

function tokenRegex(token: string): string {
  switch (token) {
    case 'YYYY':
      return '(\\d{4})';
    case 'YY':
      return '(\\d{2})';
    case 'MMMM':
      return `(${MONTH_FULL.join('|')})`;
    case 'MMM':
      return `(${MONTH_SHORT.join('|')})`;
    case 'MM':
      return '(\\d{2})';
    case 'M':
      return '(\\d{1,2})';
    case 'DD':
      return '(\\d{2})';
    case 'D':
      return '(\\d{1,2})';
    case 'HH':
      return '(\\d{2})';
    case 'mm':
      return '(\\d{2})';
    case 'ss':
      return '(\\d{2})';
    default:
      return '';
  }
}

function expandYear(year: number): number {
  return year >= 70 ? 1900 + year : 2000 + year;
}

function monthIndex(name: string, full: boolean): number {
  const list = full ? MONTH_FULL : MONTH_SHORT;
  const index = list.findIndex(
    (month) => month.toLowerCase() === name.toLowerCase(),
  );
  return index + 1;
}

export function parseDate(value: string, pattern: string): DateParts | null {
  if (patternError(pattern)) return null;
  const direct = parseExact(value.trim(), pattern);
  if (direct) return direct;
  const stripped = value
    .trim()
    .replace(/(\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/i, '');
  if (stripped === value.trim()) return null;
  return parseExact(stripped, pattern);
}

function parseExact(value: string, pattern: string): DateParts | null {
  const parts = tokenizePattern(pattern);
  const tokens = parts.flatMap((part) =>
    part.type === 'token' ? [part.token] : [],
  );
  const source = parts
    .map((part) =>
      part.type === 'literal' ? escapeRegex(part.text) : tokenRegex(part.token),
    )
    .join('');
  const match = new RegExp(`^${source}$`, 'i').exec(value);
  if (!match) return null;

  let year: number | null = null;
  let month: number | null = null;
  let day: number | null = null;
  let hour = 0;
  let minute = 0;
  let second = 0;

  tokens.forEach((token, index) => {
    const raw = match[index + 1] ?? '';
    const numeric = Number(raw);
    switch (token) {
      case 'YYYY':
        year = numeric;
        break;
      case 'YY':
        year = expandYear(numeric);
        break;
      case 'MMMM':
        month = monthIndex(raw, true);
        break;
      case 'MMM':
        month = monthIndex(raw, false);
        break;
      case 'MM':
      case 'M':
        month = numeric;
        break;
      case 'DD':
      case 'D':
        day = numeric;
        break;
      case 'HH':
        hour = numeric;
        break;
      case 'mm':
        minute = numeric;
        break;
      case 'ss':
        second = numeric;
        break;
      default:
        break;
    }
  });

  if (year === null || month === null || month < 1) return null;
  const resolvedDay = day ?? 1;
  if (
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    resolvedDay < 1
  ) {
    return null;
  }
  const probe = new Date(Date.UTC(year, month - 1, resolvedDay));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== resolvedDay
  ) {
    return null;
  }
  return {
    year,
    month,
    day: resolvedDay,
    hour,
    minute,
    second,
  };
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

export function formatDate(parts: DateParts, pattern: string): string | null {
  if (patternError(pattern)) return null;
  return tokenizePattern(pattern)
    .map((part) => {
      if (part.type === 'literal') return part.text;
      switch (part.token) {
        case 'YYYY':
          return pad(parts.year, 4);
        case 'YY':
          return pad(parts.year % 100, 2);
        case 'MMMM':
          return MONTH_FULL[parts.month - 1] ?? '';
        case 'MMM':
          return MONTH_SHORT[parts.month - 1] ?? '';
        case 'MM':
          return pad(parts.month, 2);
        case 'M':
          return String(parts.month);
        case 'DD':
          return pad(parts.day, 2);
        case 'D':
          return String(parts.day);
        case 'HH':
          return pad(parts.hour, 2);
        case 'mm':
          return pad(parts.minute, 2);
        case 'ss':
          return pad(parts.second, 2);
        default:
          return '';
      }
    })
    .join('');
}

export function detectDatePattern(values: string[]): {
  pattern: string | null;
  ambiguous: boolean;
} {
  const samples = values
    .map((value) => value.trim())
    .filter((value) => value !== '')
    .slice(0, 40);
  if (samples.length === 0) return { pattern: null, ambiguous: false };

  const scored = AUTO_DATE_PATTERNS.map((pattern) => ({
    pattern,
    score: samples.filter((value) => parseDate(value, pattern) !== null).length,
  })).filter((item) => item.score > 0);
  if (scored.length === 0) return { pattern: null, ambiguous: false };

  const top = Math.max(...scored.map((item) => item.score));
  const tied = scored.filter((item) => item.score === top);
  const monthFirst = tied.some(
    (item) => item.pattern === 'MM/DD/YYYY' || item.pattern === 'M/D/YYYY',
  );
  const dayFirst = tied.some(
    (item) => item.pattern === 'DD/MM/YYYY' || item.pattern === 'D/M/YYYY',
  );
  if (monthFirst && dayFirst) {
    return { pattern: 'MM/DD/YYYY', ambiguous: true };
  }

  const preference = [
    'YYYY-MM-DDTHH:mm:ss',
    'YYYY-MM-DD HH:mm:ss',
    'YYYY-MM-DD HH:mm',
    'YYYY-MM-DD',
    'YYYY/MM/DD',
    'YYYY.MM.DD',
    'MM/DD/YYYY',
    'DD/MM/YYYY',
    'DD.MM.YYYY',
    'MM-DD-YYYY',
    'DD-MM-YYYY',
    'MMM D, YYYY',
    'MMMM D, YYYY',
    'DD MMM YYYY',
    'D MMMM YYYY',
    'M/D/YYYY',
    'D/M/YYYY',
  ];
  for (const pattern of preference) {
    if (tied.some((item) => item.pattern === pattern)) {
      return { pattern, ambiguous: false };
    }
  }
  return { pattern: tied[0]?.pattern ?? null, ambiguous: false };
}

function unresolved(
  value: string,
  unparsed: UnmappedBehavior,
  fallback: string,
): string {
  if (unparsed === 'blank') return '';
  if (unparsed === 'fallback') return fallback;
  return value;
}

export function formatDateValue(
  value: string,
  inputFormat: string,
  outputFormat: string,
  unparsed: UnmappedBehavior,
  fallback: string,
  detected: string | null,
): string {
  if (value.trim() === '') return '';
  const pattern = inputFormat === 'auto' ? detected : inputFormat;
  if (!pattern || patternError(outputFormat)) {
    return unresolved(value, unparsed, fallback);
  }
  const parts = parseDate(value, pattern);
  if (!parts) return unresolved(value, unparsed, fallback);
  return formatDate(parts, outputFormat) ?? unresolved(value, unparsed, fallback);
}

export function formatDateColumn(
  values: string[],
  inputFormat: string,
  outputFormat: string,
  unparsed: UnmappedBehavior,
  fallback: string,
): string[] {
  const detected =
    inputFormat === 'auto' ? detectDatePattern(values).pattern : inputFormat;
  return values.map((value) =>
    formatDateValue(
      value,
      inputFormat,
      outputFormat,
      unparsed,
      fallback,
      detected,
    ),
  );
}
