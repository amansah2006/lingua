import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LRC_REWARDS,
  applyCreditTransaction,
  computeHistoryStats,
  computeLrcTier,
  createCreditTransaction,
  createInitialGuestWallet,
  formatLrc,
  formatTableAsCsv,
} from './credits';
import type { SavedDocument } from '../types/document';

test('computeLrcTier returns accurate tier and progress across thresholds', () => {
  const explorer = computeLrcTier(50);
  assert.equal(explorer.name, 'Explorer');
  assert.equal(explorer.nextThreshold, 150);
  assert.equal(explorer.creditsToNext, 100);
  assert.equal(explorer.progressPercent, 33);

  const analyst = computeLrcTier(150);
  assert.equal(analyst.name, 'Analyst');
  assert.equal(analyst.nextThreshold, 400);

  const scholar = computeLrcTier(3000);
  assert.equal(scholar.name, 'Scholar');
  assert.equal(scholar.nextThreshold, null);
  assert.equal(scholar.progressPercent, 100);
});

test('wallet initializes with guest starter bonus and applies transactions cleanly', () => {
  const wallet = createInitialGuestWallet();
  assert.equal(wallet.balance, 50);
  assert.equal(wallet.transactions.length, 1);

  const tx = createCreditTransaction('analyze_url', 'https://example.com');
  assert.equal(tx.amount, LRC_REWARDS.analyze_url.amount);

  const next = applyCreditTransaction(wallet, tx);
  assert.equal(next.balance, 70);
  assert.equal(next.lifetimeEarned, 70);
  assert.equal(next.transactions[0].id, tx.id);
  assert.equal(formatLrc(next.balance), '70 LRC');
});

test('formatTableAsCsv properly escapes quotes, commas, and newlines', () => {
  const csv = formatTableAsCsv(
    ['Region', 'Notes'],
    [['Tokyo, JP', 'Said "hello"\nworld']]
  );
  assert.equal(csv, 'Region,Notes\n"Tokyo, JP","Said ""hello"" world"');
});

test('computeHistoryStats aggregates documents, languages, web scrapes, and translations', () => {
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
      translations: { es: { targetLanguage: 'Spanish', targetCode: 'es', direction: 'ltr', summary: '', translatedText: '', updatedAt: '' } },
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
});
