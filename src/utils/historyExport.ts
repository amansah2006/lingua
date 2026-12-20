import type { SavedDocument } from '../types/document';

export interface HistoryStats {
  totalDocs: number;
  userAnalyzedDocs: number;
  webScrapesCount: number;
  languagesCount: number;
  translationsCount: number;
  questionsCount: number;
  totalWords: number;
}

export function computeHistoryStats(docs: SavedDocument[]): HistoryStats {
  const languages = new Set<string>();
  let userAnalyzedDocs = 0;
  let webScrapesCount = 0;
  let translationsCount = 0;
  let questionsCount = 0;
  let totalWords = 0;

  for (const doc of docs) {
    if (!doc.isSample) userAnalyzedDocs += 1;
    if (doc.sourceKind === 'url' || Boolean(doc.analysis.sourceUrl)) webScrapesCount += 1;
    if (doc.analysis.detectedLanguage) languages.add(doc.analysis.detectedLanguage);
    translationsCount += Object.keys(doc.translations || {}).length;
    questionsCount += (doc.qaHistory || []).filter((m) => m.role === 'user').length;
    totalWords += doc.wordCount || 0;
  }

  return {
    totalDocs: docs.length,
    userAnalyzedDocs,
    webScrapesCount,
    languagesCount: languages.size,
    translationsCount,
    questionsCount,
    totalWords,
  };
}

export function formatTableAsCsv(headers: string[], rows: string[][]): string {
  const escape = (cell: string) => {
    const clean = String(cell ?? '').replace(/\r?\n/g, ' ');
    if (/[",]/.test(clean)) {
      return `"${clean.replace(/"/g, '""')}"`;
    }
    return clean;
  };
  const lines: string[] = [];
  if (headers.length > 0) {
    lines.push(headers.map(escape).join(','));
  }
  for (const row of rows) {
    lines.push(row.map(escape).join(','));
  }
  return lines.join('\n');
}
