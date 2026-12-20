import test from 'node:test';
import assert from 'node:assert/strict';
import { computeHistoryStats, formatTableAsCsv } from './historyExport';
import type { SavedDocument } from '../types/document';

test('formatTableAsCsv properly escapes quotes, commas, and newlines', () => {
  const csv = formatTableAsCsv(
    ['Region', 'Notes'],
    [['Tokyo, JP', 'Said "hello"\nworld']]
  );
  assert.equal(csv, 'Region,Notes\n"Tokyo, JP","Said ""hello"" world"');
});

test('computeHistoryStats aggregates documents, languages, web scrapes, translations, and words', () => {
  const docs: SavedDocument[] = [
    {
      id: 'd1',
      fileName: 'example.com.html',
      fileSize: 1200,
      mimeType: 'text/html',
      category: 'document',
      sourceKind: 'url',
      uploadedAt: '2026-12-20T00:00:00Z',
      wordCount: 300,
      charCount: 1800,
      readingTimeMinutes: 2,
      translations: {
        es: {
          targetLanguage: 'Spanish',
          targetCode: 'es',
          direction: 'ltr',
          summary: '',
          translatedText: '',
          updatedAt: '',
        },
      },
      qaHistory: [{ id: 'q1', role: 'user', content: 'Hi?', timestamp: '' }],
      analysis: {
        detectedLanguage: 'English',
        languageCode: 'en',
        script: 'Latin',
        direction: 'ltr',
        documentType: 'Article',
        title: 'Example',
        summary: 'S',
        keyTakeaways: [],
        tone: 'Neutral',
        complexity: 'Accessible',
        topics: [],
        entities: [],
        extractedText: 'Text',
        actionItems: [],
      },
    },
  ];
  const stats = computeHistoryStats(docs);
  assert.equal(stats.totalDocs, 1);
  assert.equal(stats.userAnalyzedDocs, 1);
  assert.equal(stats.webScrapesCount, 1);
  assert.equal(stats.languagesCount, 1);
  assert.equal(stats.translationsCount, 1);
  assert.equal(stats.questionsCount, 1);
  assert.equal(stats.totalWords, 300);
});
