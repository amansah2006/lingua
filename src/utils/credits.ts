import type { CreditActionType, CreditTransaction, CreditWallet, SavedDocument } from '../types/document';

export const LRC_SYMBOL = 'LRC';
export const GUEST_WELCOME_CREDITS = 50;
export const ACCOUNT_WELCOME_CREDITS = 100;

export const LRC_REWARDS: Record<CreditActionType, { amount: number; label: string }> = {
  welcome_bonus: { amount: ACCOUNT_WELCOME_CREDITS, label: 'Welcome bonus' },
  analyze_file: { amount: 15, label: 'File analyzed' },
  analyze_url: { amount: 20, label: 'Website scraped & analyzed' },
  analyze_text: { amount: 10, label: 'Text analyzed' },
  quick_scrape: { amount: 5, label: 'Web scrape preview' },
  translate: { amount: 8, label: 'Document translated' },
  ask_question: { amount: 3, label: 'Q&A question answered' },
  tts_listen: { amount: 2, label: 'Read aloud playback' },
};

export interface LrcTier {
  name: string;
  minCredits: number;
  nextThreshold: number | null;
  progressPercent: number;
  creditsToNext: number;
}

const TIERS: ReadonlyArray<{ name: string; min: number }> = [
  { name: 'Explorer', min: 0 },
  { name: 'Analyst', min: 150 },
  { name: 'Polyglot', min: 400 },
  { name: 'Archivist', min: 1000 },
  { name: 'Scholar', min: 2500 },
];

export function computeLrcTier(lifetimeEarned: number): LrcTier {
  const safeTotal = Math.max(0, Math.floor(Number(lifetimeEarned) || 0));
  let idx = 0;
  for (let i = 0; i < TIERS.length; i += 1) {
    if (safeTotal >= TIERS[i].min) idx = i;
  }
  const current = TIERS[idx];
  const next = TIERS[idx + 1] ?? null;

  if (!next) {
    return {
      name: current.name,
      minCredits: current.min,
      nextThreshold: null,
      progressPercent: 100,
      creditsToNext: 0,
    };
  }

  const span = Math.max(1, next.min - current.min);
  const progress = Math.min(100, Math.max(0, Math.round(((safeTotal - current.min) / span) * 100)));
  return {
    name: current.name,
    minCredits: current.min,
    nextThreshold: next.min,
    progressPercent: progress,
    creditsToNext: Math.max(0, next.min - safeTotal),
  };
}

export function createCreditTransaction(
  action: CreditActionType,
  referenceTitle: string,
  overrideAmount?: number
): CreditTransaction {
  const meta = LRC_REWARDS[action];
  const amount = Math.max(1, Math.min(200, overrideAmount ?? meta.amount));
  const safeTitle = (referenceTitle || 'LinguaRead').trim().slice(0, 140) || 'LinguaRead';
  return {
    id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    action,
    amount,
    label: meta.label,
    referenceTitle: safeTitle,
    createdAt: new Date().toISOString(),
  };
}

export function createInitialGuestWallet(): CreditWallet {
  const welcomeTx = createCreditTransaction('welcome_bonus', 'Guest Starter Wallet', GUEST_WELCOME_CREDITS);
  return {
    balance: welcomeTx.amount,
    lifetimeEarned: welcomeTx.amount,
    transactions: [welcomeTx],
  };
}

export function applyCreditTransaction(wallet: CreditWallet, tx: CreditTransaction): CreditWallet {
  return {
    balance: Math.min(1_000_000, wallet.balance + tx.amount),
    lifetimeEarned: Math.min(1_000_000, wallet.lifetimeEarned + tx.amount),
    transactions: [tx, ...wallet.transactions].slice(0, 100),
  };
}

export function formatLrc(amount: number): string {
  return `${Math.max(0, Math.floor(Number(amount) || 0)).toLocaleString()} ${LRC_SYMBOL}`;
}

export function computeHistoryStats(documents: SavedDocument[]): {
  totalDocs: number;
  userAnalyzedDocs: number;
  totalWords: number;
  languagesCount: number;
  webScrapesCount: number;
  translationsCount: number;
  questionsCount: number;
} {
  const langs = new Set<string>();
  let totalWords = 0;
  let webScrapesCount = 0;
  let translationsCount = 0;
  let questionsCount = 0;
  let userAnalyzedDocs = 0;

  for (const doc of documents) {
    if (!doc.isSample) userAnalyzedDocs += 1;
    totalWords += Number(doc.wordCount || 0);
    if (doc.analysis?.detectedLanguage) langs.add(doc.analysis.detectedLanguage);
    if (doc.sourceKind === 'url' || doc.analysis?.webScrape || doc.analysis?.sourceUrl) {
      webScrapesCount += 1;
    }
    translationsCount += Object.keys(doc.translations || {}).length;
    questionsCount += (doc.qaHistory || []).filter((m) => m.role === 'user').length;
  }

  return {
    totalDocs: documents.length,
    userAnalyzedDocs,
    totalWords,
    languagesCount: langs.size,
    webScrapesCount,
    translationsCount,
    questionsCount,
  };
}

export function formatTableAsCsv(headers: string[], rows: string[][]): string {
  const escapeCell = (val: string) => {
    const clean = String(val ?? '').replace(/\r?\n/g, ' ');
    if (/[",]/.test(clean)) return `"${clean.replace(/"/g, '""')}"`;
    return clean;
  };
  const lines: string[] = [];
  if (headers.length > 0) lines.push(headers.map(escapeCell).join(','));
  for (const row of rows) {
    lines.push(row.map(escapeCell).join(','));
  }
  return lines.join('\n');
}
