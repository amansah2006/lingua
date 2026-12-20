export type FileCategory =
  | 'document'
  | 'spreadsheet'
  | 'presentation'
  | 'image'
  | 'audio'
  | 'video'
  | 'code'
  | 'text'
  | 'other';

export type AnalysisDepth = 'concise' | 'standard' | 'detailed';

export type AnalysisFocus =
  | 'comprehensive'
  | 'executive'
  | 'study'
  | 'data'
  | 'seo';

export type SourceKind = 'file' | 'url' | 'paste' | 'sample';

export type TtsEngine = 'studio' | 'browser';

export type TtsVoice = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export type TtsStyle = 'natural' | 'narrator' | 'articulate' | 'anchor';

export interface EntityItem {
  term: string;
  category: string;
  context: string;
}

export interface KeyFigureItem {
  value: string;
  label: string;
}

export interface OutlineSection {
  heading: string;
  summary: string;
}

export interface ScrapedHeading {
  level: number;
  text: string;
}

export interface ScrapedLink {
  text: string;
  href: string;
  isExternal: boolean;
}

export interface ScrapedTable {
  caption: string;
  headers: string[];
  rows: string[][];
}

export interface ScrapedImage {
  src: string;
  alt: string;
}

export interface WebScrapeData {
  url: string;
  title: string;
  description: string;
  author: string;
  publishedDate: string;
  canonicalUrl: string;
  lang: string;
  wordCount: number;
  paragraphCount: number;
  headings: ScrapedHeading[];
  links: ScrapedLink[];
  tables: ScrapedTable[];
  images: ScrapedImage[];
}

export interface DocumentAnalysis {
  detectedLanguage: string;
  languageCode: string;
  script: string;
  direction: 'ltr' | 'rtl';
  documentType: string;
  title: string;
  summary: string;
  keyTakeaways: string[];
  tone: string;
  complexity: string;
  topics: string[];
  entities: EntityItem[];
  extractedText: string;
  actionItems: string[];
  warnings?: string[];
  // Advanced efficiency insights (optional for backward compatibility)
  sentiment?: 'Positive' | 'Neutral' | 'Negative' | 'Mixed';
  sentimentNote?: string;
  keyFigures?: KeyFigureItem[];
  outline?: OutlineSection[];
  suggestedQuestions?: string[];
  credibilityNotes?: string[];
  focusMode?: AnalysisFocus;
  sourceUrl?: string;
  webScrape?: WebScrapeData;
}

export interface TranslationRecord {
  targetLanguage: string;
  targetCode: string;
  direction: 'ltr' | 'rtl';
  summary: string;
  translatedText: string;
  updatedAt: string;
}

export interface QaMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface SavedDocument {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  category: FileCategory;
  uploadedAt: string;
  analysis: DocumentAnalysis;
  translations: Record<string, TranslationRecord>;
  qaHistory: QaMessage[];
  wordCount: number;
  charCount: number;
  readingTimeMinutes: number;
  isSample?: boolean;
  sourceKind?: SourceKind;
  creditsEarned?: number;
}

export type CreditActionType =
  | 'welcome_bonus'
  | 'analyze_file'
  | 'analyze_url'
  | 'analyze_text'
  | 'quick_scrape'
  | 'translate'
  | 'ask_question'
  | 'tts_listen';

export interface CreditTransaction {
  id: string;
  action: CreditActionType;
  amount: number;
  label: string;
  referenceTitle: string;
  createdAt: string;
}

export interface CreditWallet {
  balance: number;
  lifetimeEarned: number;
  transactions: CreditTransaction[];
}

export interface SpeechQueueState {
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'error';
  engine: TtsEngine;
  voice: TtsVoice;
  style: TtsStyle;
  rate: number;
  title: string;
  text: string;
  languageCode: string;
  currentTime: number;
  duration: number;
  chunkIndex: number;
  totalChunks: number;
  audioUrl: string | null;
  error: string | null;
}

export const ANALYSIS_FOCUS_OPTIONS: ReadonlyArray<{
  id: AnalysisFocus;
  label: string;
  description: string;
}> = [
  { id: 'comprehensive', label: 'Full Analysis', description: 'Balanced summary, outline, KPIs, and credibility checks' },
  { id: 'executive', label: 'Executive Brief', description: 'Decision-ready brief, key figures, and immediate actions' },
  { id: 'study', label: 'Study Notes', description: 'Structured outline, key concepts, and review questions' },
  { id: 'data', label: 'Data & Tables', description: 'Focus on metrics, statistics, dates, and structured figures' },
  { id: 'seo', label: 'SEO & Structure', description: 'Headings, metadata, readability, audience, and link audit' },
];

export const SUPPORTED_TARGET_LANGUAGES: ReadonlyArray<{
  code: string;
  label: string;
  nativeLabel: string;
  direction: 'ltr' | 'rtl';
}> = [
  { code: 'en', label: 'English', nativeLabel: 'English', direction: 'ltr' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español', direction: 'ltr' },
  { code: 'fr', label: 'French', nativeLabel: 'Français', direction: 'ltr' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch', direction: 'ltr' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', direction: 'ltr' },
  { code: 'zh', label: 'Chinese (Simplified)', nativeLabel: '简体中文', direction: 'ltr' },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語', direction: 'ltr' },
  { code: 'ko', label: 'Korean', nativeLabel: '한국어', direction: 'ltr' },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية', direction: 'rtl' },
  { code: 'pt', label: 'Portuguese', nativeLabel: 'Português', direction: 'ltr' },
  { code: 'ru', label: 'Russian', nativeLabel: 'Русский', direction: 'ltr' },
  { code: 'it', label: 'Italian', nativeLabel: 'Italiano', direction: 'ltr' },
  { code: 'ur', label: 'Urdu', nativeLabel: 'اردو', direction: 'rtl' },
  { code: 'tr', label: 'Turkish', nativeLabel: 'Türkçe', direction: 'ltr' },
  { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা', direction: 'ltr' },
  { code: 'vi', label: 'Vietnamese', nativeLabel: 'Tiếng Việt', direction: 'ltr' },
];

export const TTS_VOICES: ReadonlyArray<{
  id: TtsVoice;
  label: string;
  tone: string;
}> = [
  { id: 'Kore', label: 'Kore', tone: 'Clear, balanced' },
  { id: 'Puck', label: 'Puck', tone: 'Warm, expressive' },
  { id: 'Charon', label: 'Charon', tone: 'Deep, composed' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Crisp, authoritative' },
  { id: 'Zephyr', label: 'Zephyr', tone: 'Light, conversational' },
];

export const TTS_STYLES: ReadonlyArray<{
  id: TtsStyle;
  label: string;
  instruction: string;
}> = [
  { id: 'natural', label: 'Natural', instruction: 'Clear, warm, natural everyday reading voice' },
  { id: 'narrator', label: 'Narrator', instruction: 'Calm, engaging audiobook narrator with gentle pacing' },
  { id: 'articulate', label: 'Study Pace', instruction: 'Measured, articulate pronunciation suitable for language learners' },
  { id: 'anchor', label: 'Broadcast', instruction: 'Crisp, confident professional newsreader tone' },
];
