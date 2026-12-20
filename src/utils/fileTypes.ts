import type { FileCategory } from '../types/document';

const EXTENSION_CATEGORY_MAP: Record<string, FileCategory> = {
  // Documents
  pdf: 'document',
  doc: 'document',
  docx: 'document',
  odt: 'document',
  rtf: 'document',
  epub: 'document',
  pages: 'document',
  tex: 'document',
  latex: 'document',
  // Spreadsheets
  xls: 'spreadsheet',
  xlsx: 'spreadsheet',
  ods: 'spreadsheet',
  csv: 'spreadsheet',
  tsv: 'spreadsheet',
  numbers: 'spreadsheet',
  // Presentations
  ppt: 'presentation',
  pptx: 'presentation',
  odp: 'presentation',
  key: 'presentation',
  // Images
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  webp: 'image',
  gif: 'image',
  bmp: 'image',
  tif: 'image',
  tiff: 'image',
  svg: 'image',
  heic: 'image',
  avif: 'image',
  // Audio
  mp3: 'audio',
  wav: 'audio',
  m4a: 'audio',
  ogg: 'audio',
  flac: 'audio',
  aac: 'audio',
  opus: 'audio',
  wma: 'audio',
  // Video
  mp4: 'video',
  mov: 'video',
  mkv: 'video',
  avi: 'video',
  webm: 'video',
  m4v: 'video',
  // Code & Structured Data
  js: 'code',
  jsx: 'code',
  ts: 'code',
  tsx: 'code',
  py: 'code',
  java: 'code',
  go: 'code',
  rs: 'code',
  rb: 'code',
  php: 'code',
  c: 'code',
  cpp: 'code',
  h: 'code',
  cs: 'code',
  swift: 'code',
  kt: 'code',
  sql: 'code',
  sh: 'code',
  json: 'code',
  yaml: 'code',
  yml: 'code',
  toml: 'code',
  xml: 'code',
  html: 'code',
  htm: 'code',
  css: 'code',
  scss: 'code',
  ini: 'code',
  env: 'code',
  // Plain text
  txt: 'text',
  md: 'text',
  markdown: 'text',
  log: 'text',
  srt: 'text',
  vtt: 'text',
  po: 'text',
  strings: 'text',
};

const RTL_LANGUAGE_CODES = new Set([
  'ar',
  'he',
  'iw',
  'fa',
  'ur',
  'yi',
  'ps',
  'sd',
  'ug',
  'ku',
  'dv',
]);

export function getFileExtension(fileName: string): string {
  const cleaned = fileName.trim().split('?')[0].split('#')[0];
  const lastDot = cleaned.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === cleaned.length - 1) return '';
  return cleaned.slice(lastDot + 1).toLowerCase();
}

export function classifyFile(fileName: string, mimeType = ''): FileCategory {
  const ext = getFileExtension(fileName);
  if (ext && EXTENSION_CATEGORY_MAP[ext]) {
    // Disambiguate webm between audio and video using MIME type if provided
    if (ext === 'webm' && mimeType.startsWith('audio/')) return 'audio';
    return EXTENSION_CATEGORY_MAP[ext];
  }

  const normalizedMime = mimeType.toLowerCase();
  if (normalizedMime.startsWith('image/')) return 'image';
  if (normalizedMime.startsWith('audio/')) return 'audio';
  if (normalizedMime.startsWith('video/')) return 'video';
  if (normalizedMime === 'application/pdf') return 'document';
  if (normalizedMime.includes('wordprocessingml') || normalizedMime.includes('msword') || normalizedMime.includes('opendocument.text')) {
    return 'document';
  }
  if (normalizedMime.includes('spreadsheetml') || normalizedMime.includes('ms-excel') || normalizedMime.includes('csv')) {
    return 'spreadsheet';
  }
  if (normalizedMime.includes('presentationml') || normalizedMime.includes('ms-powerpoint')) {
    return 'presentation';
  }
  if (normalizedMime.startsWith('text/')) return 'text';
  if (normalizedMime.includes('json') || normalizedMime.includes('xml') || normalizedMime.includes('javascript')) {
    return 'code';
  }

  return 'other';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return unitIndex === 0 ? `${Math.round(value)} B` : `${value.toFixed(value < 10 ? 1 : 0)} ${units[unitIndex]}`;
}

export function formatCategoryLabel(category: FileCategory): string {
  switch (category) {
    case 'document':
      return 'Document';
    case 'spreadsheet':
      return 'Spreadsheet';
    case 'presentation':
      return 'Presentation';
    case 'image':
      return 'Image';
    case 'audio':
      return 'Audio';
    case 'video':
      return 'Video';
    case 'code':
      return 'Code & Data';
    case 'text':
      return 'Text';
    default:
      return 'File';
  }
}

export function isRtlLanguageCode(languageCode: string): boolean {
  const base = languageCode.trim().toLowerCase().split(/[-_]/)[0];
  return RTL_LANGUAGE_CODES.has(base);
}

/**
 * Computes word count, character count, and estimated reading time accurately
 * across space-delimited scripts (Latin, Cyrillic, Arabic, Devanagari) and
 * non-space-delimited scripts (CJK: Chinese, Japanese, Korean ideographs).
 */
export function computeTextStats(text: string): {
  wordCount: number;
  charCount: number;
  readingTimeMinutes: number;
} {
  const trimmed = text.trim();
  if (!trimmed) {
    return { wordCount: 0, charCount: 0, readingTimeMinutes: 0 };
  }

  const charCount = trimmed.length;
  // Count CJK ideographs / Hiragana / Katakana characters individually as approximate word units
  const cjkMatches = trimmed.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;

  // Replace CJK characters with spaces and count remaining whitespace-delimited tokens
  const nonCjk = trimmed.replace(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g, ' ');
  const spacedWords = nonCjk.split(/\s+/).filter(Boolean).length;

  // For CJK, ~2 characters approximate 1 word equivalent for reading speed
  const wordCount = spacedWords + Math.ceil(cjkCount / 2);
  const readingTimeMinutes = Math.max(1, Math.ceil(wordCount / 200));

  return { wordCount, charCount, readingTimeMinutes };
}

/**
 * Splits long text into natural sentence/paragraph chunks for smooth TTS playback.
 */
export function chunkTextForSpeech(text: string, maxChars = 1200): string[] {
  const cleaned = text.replace(/\s+\n/g, '\n').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const chunks: string[] = [];
  const paragraphs = cleaned.split(/\n{2,}/);
  let current = '';

  const pushCurrent = () => {
    if (current.trim()) {
      chunks.push(current.trim());
      current = '';
    }
  };

  for (const rawPara of paragraphs) {
    const para = rawPara.trim();
    if (!para) continue;

    if ((current + (current ? '\n\n' : '') + para).length <= maxChars) {
      current = current ? `${current}\n\n${para}` : para;
      continue;
    }

    pushCurrent();

    if (para.length <= maxChars) {
      current = para;
      continue;
    }

    // Split oversized paragraphs on multilingual sentence terminators (. ! ? 。 ！ ？ । ؛)
    const sentences = para.match(/[^.!?。！？।؛]+[.!?。！？।؛\s]*/g) ?? [para];
    for (const sentence of sentences) {
      const s = sentence.trim();
      if (!s) continue;
      if ((current + (current ? ' ' : '') + s).length <= maxChars) {
        current = current ? `${current} ${s}` : s;
      } else {
        pushCurrent();
        if (s.length <= maxChars) {
          current = s;
        } else {
          // Hard slice as last resort
          for (let i = 0; i < s.length; i += maxChars) {
            chunks.push(s.slice(i, i + maxChars).trim());
          }
        }
      }
    }
  }

  pushCurrent();
  return chunks.filter(Boolean);
}

export function formatTimeClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[\r\n\t\0]/g, ' ')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim();
  return cleaned.slice(0, 140) || 'untitled-document';
}

export function normalizeBcp47ForSpeech(languageCode: string): string {
  const base = languageCode.trim().toLowerCase().split(/[-_]/)[0];
  const map: Record<string, string> = {
    en: 'en-US',
    es: 'es-ES',
    fr: 'fr-FR',
    de: 'de-DE',
    hi: 'hi-IN',
    zh: 'zh-CN',
    ja: 'ja-JP',
    ko: 'ko-KR',
    ar: 'ar-SA',
    pt: 'pt-BR',
    ru: 'ru-RU',
    it: 'it-IT',
    ur: 'ur-PK',
    tr: 'tr-TR',
    bn: 'bn-BD',
    vi: 'vi-VN',
  };
  return map[base] || languageCode || 'en-US';
}
