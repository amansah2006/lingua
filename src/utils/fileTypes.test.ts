import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chunkTextForSpeech,
  classifyFile,
  computeTextStats,
  formatFileSize,
  formatTimeClock,
  getFileExtension,
  isRtlLanguageCode,
  normalizeBcp47ForSpeech,
  sanitizeFileName,
} from './fileTypes';

test('getFileExtension extracts normalized lowercase extensions', () => {
  assert.equal(getFileExtension('report.PDF'), 'pdf');
  assert.equal(getFileExtension('archive.tar.gz'), 'gz');
  assert.equal(getFileExtension('README'), '');
  assert.equal(getFileExtension('.gitignore'), '');
  assert.equal(getFileExtension('notes.md?v=2#top'), 'md');
});

test('classifyFile categorizes common and unusual file types accurately', () => {
  assert.equal(classifyFile('contract.pdf'), 'document');
  assert.equal(classifyFile('proposal.docx'), 'document');
  assert.equal(classifyFile('budget.xlsx'), 'spreadsheet');
  assert.equal(classifyFile('deck.pptx'), 'presentation');
  assert.equal(classifyFile('scan.png'), 'image');
  assert.equal(classifyFile('memo.mp3'), 'audio');
  assert.equal(classifyFile('recording.webm', 'audio/webm'), 'audio');
  assert.equal(classifyFile('clip.webm', 'video/webm'), 'video');
  assert.equal(classifyFile('schema.json'), 'code');
  assert.equal(classifyFile('subtitles.srt'), 'text');
  assert.equal(classifyFile('custom.unknownbin'), 'other');
  assert.equal(classifyFile('noext', 'text/plain'), 'text');
});

test('formatFileSize formats byte ranges cleanly', () => {
  assert.equal(formatFileSize(0), '0 B');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(15 * 1024 * 1024), '15 MB');
});

test('isRtlLanguageCode detects right-to-left scripts', () => {
  assert.equal(isRtlLanguageCode('ar'), true);
  assert.equal(isRtlLanguageCode('ar-SA'), true);
  assert.equal(isRtlLanguageCode('ur'), true);
  assert.equal(isRtlLanguageCode('he'), true);
  assert.equal(isRtlLanguageCode('fa'), true);
  assert.equal(isRtlLanguageCode('ja'), false);
  assert.equal(isRtlLanguageCode('en-US'), false);
});

test('computeTextStats handles Latin, Arabic, and Japanese text', () => {
  const english = computeTextStats('Hello world from LinguaRead document studio.');
  assert.equal(english.wordCount, 6);
  assert.equal(english.readingTimeMinutes, 1);

  const japanese = computeTextStats('東京の新しい都市計画は再生可能エネルギーと公共交通機関を優先します。');
  assert.ok(japanese.wordCount >= 14);
  assert.equal(japanese.readingTimeMinutes, 1);

  const empty = computeTextStats('   ');
  assert.deepEqual(empty, { wordCount: 0, charCount: 0, readingTimeMinutes: 0 });
});

test('chunkTextForSpeech splits long multilingual documents cleanly', () => {
  const shortChunks = chunkTextForSpeech('Short sentence.', 100);
  assert.deepEqual(shortChunks, ['Short sentence.']);

  const longParagraph = 'First sentence here. '.repeat(20).trim();
  const chunks = chunkTextForSpeech(longParagraph, 120);
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 120);
  }
  assert.equal(chunks.join(' ').replace(/\s+/g, ' '), longParagraph);

  const jaText = 'これは日本語のテスト文章です。次の文が続きます。さらに別の文も追加します。';
  const jaChunks = chunkTextForSpeech(jaText, 24);
  assert.ok(jaChunks.length >= 2);
});

test('formatTimeClock, sanitizeFileName, and normalizeBcp47ForSpeech work as expected', () => {
  assert.equal(formatTimeClock(0), '0:00');
  assert.equal(formatTimeClock(65), '1:05');
  assert.equal(formatTimeClock(125.9), '2:05');
  assert.equal(sanitizeFileName('bad/name:file?.pdf'), 'bad_name_file_.pdf');
  assert.equal(normalizeBcp47ForSpeech('ja'), 'ja-JP');
  assert.equal(normalizeBcp47ForSpeech('ar-EG'), 'ar-SA');
});
