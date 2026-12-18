import { useMemo, useState } from 'react';

import { detectDelimiter, parseCsv, splitTable } from './csv';
import {
  combineSources,
  sourceFormatProblem,
  type CombinedSources,
  type SourceFile,
  type SourceFormat,
} from './sources';
import type { Delimiter } from './types';

export const DELIMITER_CHOICES = {
  comma: ',',
  semicolon: ';',
  tab: '\t',
  pipe: '|',
} as const;

export type DelimiterChoice = 'auto' | keyof typeof DELIMITER_CHOICES;

export type ParsedSources = CombinedSources & { delimiter: Delimiter };

type Options = {
  /** Called when files are loaded into an empty workspace, with the table they form. */
  onFirstLoad: (table: CombinedSources) => void;
};

async function readSourceFile(file: File): Promise<SourceFile | { error: string }> {
  let text: string;
  try {
    text = await file.text();
  } catch {
    return { error: `Could not read ${file.name}.` };
  }
  if (text.includes('\u0000')) {
    return { error: `${file.name} does not look like a text CSV.` };
  }
  return { name: file.name, text };
}

export function useSourceFiles({ onFirstLoad }: Options) {
  const [files, setFiles] = useState<SourceFile[]>([]);
  const [loadId, setLoadId] = useState(0);
  const [delimiterChoice, setDelimiterChoice] = useState<DelimiterChoice>('auto');
  const [hasHeader, setHasHeader] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);

  const parsed = useMemo((): ParsedSources | null => {
    if (files.length === 0) return null;
    const delimiter: Delimiter =
      delimiterChoice === 'auto'
        ? detectDelimiter(files[0].text)
        : DELIMITER_CHOICES[delimiterChoice];
    return { delimiter, ...combineSources(files, delimiter, hasHeader) };
  }, [files, delimiterChoice, hasHeader]);

  const addFiles = async (incoming: File[]) => {
    if (incoming.length === 0) return;
    const results = await Promise.all(incoming.map(readSourceFile));
    const firstLoad = !parsed;
    let format: SourceFormat | null = parsed
      ? {
          detectedDelimiter: detectDelimiter(files[0].text),
          delimiter: parsed.delimiter,
          hasHeader,
          headers: parsed.headers,
        }
      : null;
    const problems: string[] = [];
    const accepted: SourceFile[] = [];

    for (const result of results) {
      if ('error' in result) {
        problems.push(result.error);
        continue;
      }
      if (!format) {
        const delimiter = detectDelimiter(result.text);
        const table = splitTable(parseCsv(result.text, delimiter), true);
        if (table.headers.length === 0) {
          problems.push(`${result.name} has no columns to read.`);
          continue;
        }
        format = {
          detectedDelimiter: delimiter,
          delimiter,
          hasHeader: true,
          headers: table.headers,
        };
        accepted.push(result);
        continue;
      }
      const problem = sourceFormatProblem(format, result);
      if (problem) problems.push(problem);
      else accepted.push(result);
    }

    setErrors(problems);
    if (!format || accepted.length === 0) return;
    if (firstLoad) {
      onFirstLoad(combineSources(accepted, format.delimiter, true));
      setDelimiterChoice('auto');
      setHasHeader(true);
      setFiles(accepted);
    } else {
      setFiles((current) => [...current, ...accepted]);
    }
    setLoadId((current) => current + 1);
  };

  const removeFile = (index: number) => {
    setFiles((current) => current.filter((_, position) => position !== index));
    setErrors([]);
  };

  const clear = () => {
    setFiles([]);
    setErrors([]);
    setLoadId((current) => current + 1);
  };

  const reset = () => {
    clear();
    setDelimiterChoice('auto');
    setHasHeader(true);
  };

  return {
    files,
    fileName: files[0]?.name ?? '',
    parsed,
    loadId,
    delimiterChoice,
    setDelimiterChoice,
    hasHeader,
    setHasHeader,
    errors,
    addFiles,
    removeFile,
    clear,
    reset,
  };
}

export type SourceFiles = ReturnType<typeof useSourceFiles>;
