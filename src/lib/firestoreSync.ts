import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  AnalysisFocus,
  CreditActionType,
  CreditTransaction,
  CreditWallet,
  FileCategory,
  QaMessage,
  SavedDocument,
  SourceKind,
  TranslationRecord,
  WebScrapeData,
} from '../types/document';
import { ACCOUNT_WELCOME_CREDITS, createCreditTransaction } from '../utils/credits';
import { db, handleFirestoreError, OperationType } from './firebase';

const VALID_CATEGORIES = new Set<FileCategory>([
  'document',
  'spreadsheet',
  'presentation',
  'image',
  'audio',
  'video',
  'code',
  'text',
  'other',
]);

const VALID_SOURCES = new Set<SourceKind>(['file', 'url', 'paste', 'sample']);
const VALID_SENTIMENTS = new Set(['Positive', 'Neutral', 'Negative', 'Mixed']);
const VALID_FOCUS = new Set<AnalysisFocus>(['comprehensive', 'executive', 'study', 'data', 'seo']);
const VALID_ACTIONS = new Set<CreditActionType>([
  'welcome_bonus',
  'analyze_file',
  'analyze_url',
  'analyze_text',
  'quick_scrape',
  'translate',
  'ask_question',
  'tts_listen',
]);

const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

function toSafeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned && ID_PATTERN.test(cleaned) ? cleaned : `doc-${Date.now()}`;
}

function clampStr(value: unknown, maxLen: number, fallback = ''): string {
  const s = typeof value === 'string' ? value : fallback;
  return s.slice(0, maxLen);
}

function sanitizeWebScrape(ws: WebScrapeData): Record<string, unknown> {
  return {
    url: clampStr(ws.url, 2048),
    title: clampStr(ws.title, 200),
    description: clampStr(ws.description, 400),
    author: clampStr(ws.author, 120),
    publishedDate: clampStr(ws.publishedDate, 60),
    canonicalUrl: clampStr(ws.canonicalUrl, 2048),
    lang: clampStr(ws.lang, 20),
    wordCount: Math.max(0, Math.min(5_000_000, Number(ws.wordCount || 0))),
    paragraphCount: Math.max(0, Math.min(100_000, Number(ws.paragraphCount || 0))),
    headings: (Array.isArray(ws.headings) ? ws.headings : []).slice(0, 25).map((h) => ({
      level: Math.max(1, Math.min(6, Number(h.level || 1))),
      text: clampStr(h.text, 160),
    })),
    links: (Array.isArray(ws.links) ? ws.links : []).slice(0, 25).map((l) => ({
      text: clampStr(l.text, 100),
      href: clampStr(l.href, 500),
      isExternal: Boolean(l.isExternal),
    })),
    tables: (Array.isArray(ws.tables) ? ws.tables : []).slice(0, 4).map((t) => ({
      caption: clampStr(t.caption, 120),
      headers: (Array.isArray(t.headers) ? t.headers : []).slice(0, 10).map((c) => clampStr(c, 100)),
      rows: (Array.isArray(t.rows) ? t.rows : []).slice(0, 10).map((row) =>
        (Array.isArray(row) ? row : []).slice(0, 10).map((c) => clampStr(c, 100))
      ),
    })),
    images: (Array.isArray(ws.images) ? ws.images : []).slice(0, 10).map((img) => ({
      src: clampStr(img.src, 500),
      alt: clampStr(img.alt, 120),
    })),
  };
}

function sanitizeAnalysis(analysis: SavedDocument['analysis']) {
  const out: Record<string, unknown> = {
    detectedLanguage: clampStr(analysis.detectedLanguage, 60, 'Unknown') || 'Unknown',
    languageCode: clampStr(analysis.languageCode, 16, 'en') || 'en',
    script: clampStr(analysis.script, 80, 'Latin') || 'Latin',
    direction: analysis.direction === 'rtl' ? 'rtl' : 'ltr',
    documentType: clampStr(analysis.documentType, 80, 'Document') || 'Document',
    title: clampStr(analysis.title, 260, 'Untitled Document') || 'Untitled Document',
    summary: clampStr(analysis.summary, 6000, ''),
    keyTakeaways: (Array.isArray(analysis.keyTakeaways) ? analysis.keyTakeaways : [])
      .slice(0, 12)
      .map((s) => clampStr(s, 1000)),
    tone: clampStr(analysis.tone, 120, 'Neutral'),
    complexity: clampStr(analysis.complexity, 120, 'Intermediate'),
    topics: (Array.isArray(analysis.topics) ? analysis.topics : [])
      .slice(0, 12)
      .map((s) => clampStr(s, 120)),
    entities: (Array.isArray(analysis.entities) ? analysis.entities : [])
      .slice(0, 25)
      .map((e) => ({
        term: clampStr(e.term, 180),
        category: clampStr(e.category, 80, 'Term'),
        context: clampStr(e.context, 400),
      })),
    extractedText: clampStr(analysis.extractedText, 150000, ''),
    actionItems: (Array.isArray(analysis.actionItems) ? analysis.actionItems : [])
      .slice(0, 20)
      .map((s) => clampStr(s, 1000)),
  };

  if (Array.isArray(analysis.warnings) && analysis.warnings.length > 0) {
    out.warnings = analysis.warnings.slice(0, 10).map((w) => clampStr(w, 500));
  }
  if (analysis.sentiment && VALID_SENTIMENTS.has(analysis.sentiment)) {
    out.sentiment = analysis.sentiment;
  }
  if (typeof analysis.sentimentNote === 'string' && analysis.sentimentNote) {
    out.sentimentNote = clampStr(analysis.sentimentNote, 400);
  }
  if (Array.isArray(analysis.keyFigures) && analysis.keyFigures.length > 0) {
    out.keyFigures = analysis.keyFigures.slice(0, 10).map((f) => ({
      value: clampStr(f.value, 60),
      label: clampStr(f.label, 120),
    }));
  }
  if (Array.isArray(analysis.outline) && analysis.outline.length > 0) {
    out.outline = analysis.outline.slice(0, 10).map((o) => ({
      heading: clampStr(o.heading, 160),
      summary: clampStr(o.summary, 600),
    }));
  }
  if (Array.isArray(analysis.suggestedQuestions) && analysis.suggestedQuestions.length > 0) {
    out.suggestedQuestions = analysis.suggestedQuestions.slice(0, 6).map((q) => clampStr(q, 240));
  }
  if (Array.isArray(analysis.credibilityNotes) && analysis.credibilityNotes.length > 0) {
    out.credibilityNotes = analysis.credibilityNotes.slice(0, 8).map((n) => clampStr(n, 400));
  }
  if (analysis.focusMode && VALID_FOCUS.has(analysis.focusMode)) {
    out.focusMode = analysis.focusMode;
  }
  if (typeof analysis.sourceUrl === 'string' && analysis.sourceUrl) {
    out.sourceUrl = clampStr(analysis.sourceUrl, 2048);
  }
  if (analysis.webScrape && typeof analysis.webScrape === 'object') {
    out.webScrape = sanitizeWebScrape(analysis.webScrape);
  }
  return out;
}

function sanitizeTranslations(translations: Record<string, TranslationRecord>) {
  const entries = Object.entries(translations || {}).slice(0, 10);
  const result: Record<string, TranslationRecord> = {};
  for (const [code, rec] of entries) {
    const safeCode = clampStr(code, 16);
    if (!safeCode || !rec) continue;
    result[safeCode] = {
      targetLanguage: clampStr(rec.targetLanguage, 60, safeCode),
      targetCode: clampStr(rec.targetCode, 16, safeCode),
      direction: rec.direction === 'rtl' ? 'rtl' : 'ltr',
      summary: clampStr(rec.summary, 6000),
      translatedText: clampStr(rec.translatedText, 80000),
      updatedAt: clampStr(rec.updatedAt, 40, new Date().toISOString()),
    };
  }
  return result;
}

function sanitizeQaHistory(history: QaMessage[]): QaMessage[] {
  return (Array.isArray(history) ? history : []).slice(-40).map((msg) => ({
    id: toSafeId(msg.id || `msg-${Date.now()}`),
    role: msg.role === 'assistant' ? 'assistant' : 'user',
    content: clampStr(msg.content, 6000),
    timestamp: clampStr(msg.timestamp, 40, new Date().toISOString()),
  }));
}

export async function upsertUserProfile(
  user: User,
  preferredLanguage = 'English'
): Promise<{ balance: number; lifetimeEarned: number }> {
  const uid = toSafeId(user.uid);
  const userPath = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const existingSnap = await getDoc(ref);
    const baseData = {
      displayName: clampStr(user.displayName || '', 120),
      email: clampStr(user.email || '', 254),
      photoURL: clampStr(user.photoURL || '', 512),
      preferredLanguage: clampStr(preferredLanguage, 60, 'English') || 'English',
      updatedAt: serverTimestamp(),
    };

    if (!existingSnap.exists()) {
      await setDoc(ref, {
        uid,
        ...baseData,
        creditsBalance: ACCOUNT_WELCOME_CREDITS,
        totalCreditsEarned: ACCOUNT_WELCOME_CREDITS,
        createdAt: serverTimestamp(),
      });
      const welcomeTx = createCreditTransaction(
        'welcome_bonus',
        'LinguaRead Account Welcome',
        ACCOUNT_WELCOME_CREDITS
      );
      await recordCreditTransaction(uid, welcomeTx, false);
      return { balance: ACCOUNT_WELCOME_CREDITS, lifetimeEarned: ACCOUNT_WELCOME_CREDITS };
    }

    const existingData = existingSnap.data();
    const balance =
      typeof existingData.creditsBalance === 'number'
        ? Math.max(0, existingData.creditsBalance)
        : ACCOUNT_WELCOME_CREDITS;
    const lifetimeEarned =
      typeof existingData.totalCreditsEarned === 'number'
        ? Math.max(0, existingData.totalCreditsEarned)
        : balance;

    if (typeof existingData.creditsBalance !== 'number') {
      await updateDoc(ref, {
        ...baseData,
        creditsBalance: balance,
        totalCreditsEarned: lifetimeEarned,
      });
      const welcomeTx = createCreditTransaction(
        'welcome_bonus',
        'LinguaRead Currency Launch Bonus',
        ACCOUNT_WELCOME_CREDITS
      );
      await recordCreditTransaction(uid, welcomeTx, false);
    } else {
      await updateDoc(ref, baseData);
    }
    return { balance, lifetimeEarned };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function recordCreditTransaction(
  uid: string,
  tx: CreditTransaction,
  incrementProfile = true
): Promise<void> {
  const safeUid = toSafeId(uid);
  const safeTxId = toSafeId(tx.id);
  const txPath = `users/${safeUid}/credits/${safeTxId}`;
  const safeAmount = Math.max(1, Math.min(200, Math.floor(tx.amount)));
  const safeAction = VALID_ACTIONS.has(tx.action) ? tx.action : 'analyze_text';

  try {
    await setDoc(doc(db, 'users', safeUid, 'credits', safeTxId), {
      id: safeTxId,
      ownerId: safeUid,
      action: safeAction,
      amount: safeAmount,
      label: clampStr(tx.label, 80, 'Activity reward') || 'Activity reward',
      referenceTitle: clampStr(tx.referenceTitle, 140, 'LinguaRead') || 'LinguaRead',
      createdAt: clampStr(tx.createdAt, 40, new Date().toISOString()),
      serverCreatedAt: serverTimestamp(),
    });

    if (incrementProfile) {
      await updateDoc(doc(db, 'users', safeUid), {
        creditsBalance: increment(safeAmount),
        totalCreditsEarned: increment(safeAmount),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, txPath);
  }
}

export async function fetchUserWallet(
  uid: string,
  profileTotals: { balance: number; lifetimeEarned: number }
): Promise<CreditWallet> {
  const safeUid = toSafeId(uid);
  const creditsPath = `users/${safeUid}/credits`;

  try {
    const q = query(
      collection(db, 'users', safeUid, 'credits'),
      where('ownerId', '==', safeUid),
      limit(60)
    );
    const snap = await getDocs(q);
    const transactions: CreditTransaction[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      transactions.push({
        id: String(d.id || docSnap.id),
        action: VALID_ACTIONS.has(d.action) ? d.action : 'analyze_text',
        amount: Math.max(1, Number(d.amount || 0)),
        label: String(d.label || 'Reward'),
        referenceTitle: String(d.referenceTitle || 'LinguaRead'),
        createdAt: String(d.createdAt || new Date().toISOString()),
      });
    });
    transactions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return {
      balance: profileTotals.balance,
      lifetimeEarned: profileTotals.lifetimeEarned,
      transactions,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, creditsPath);
  }
}

export async function fetchUserDocuments(uid: string): Promise<SavedDocument[]> {
  const safeUid = toSafeId(uid);
  const docsPath = `users/${safeUid}/documents`;

  try {
    const q = query(
      collection(db, 'users', safeUid, 'documents'),
      where('ownerId', '==', safeUid),
      limit(50)
    );
    const snap = await getDocs(q);
    const items: SavedDocument[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      items.push({
        id: String(data.id || docSnap.id),
        fileName: String(data.fileName || 'document'),
        fileSize: Number(data.fileSize || 0),
        mimeType: String(data.mimeType || 'text/plain'),
        category: VALID_CATEGORIES.has(data.category) ? data.category : 'other',
        sourceKind: VALID_SOURCES.has(data.sourceKind) ? data.sourceKind : 'file',
        creditsEarned: typeof data.creditsEarned === 'number' ? data.creditsEarned : 0,
        uploadedAt: String(data.uploadedAt || new Date().toISOString()),
        wordCount: Number(data.wordCount || 0),
        charCount: Number(data.charCount || 0),
        readingTimeMinutes: Number(data.readingTimeMinutes || 1),
        analysis: data.analysis as SavedDocument['analysis'],
        translations: (data.translations || {}) as Record<string, TranslationRecord>,
        qaHistory: (Array.isArray(data.qaHistory) ? data.qaHistory : []) as QaMessage[],
      });
    });

    items.sort((a, b) => (b.uploadedAt || '').localeCompare(a.uploadedAt || ''));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, docsPath);
  }
}

export async function saveUserDocument(uid: string, saved: SavedDocument): Promise<SavedDocument> {
  const safeUid = toSafeId(uid);
  const safeDocId = toSafeId(saved.id);
  const docPath = `users/${safeUid}/documents/${safeDocId}`;

  const payload: Record<string, unknown> = {
    id: safeDocId,
    ownerId: safeUid,
    fileName: clampStr(saved.fileName, 180, 'untitled.txt') || 'untitled.txt',
    fileSize: Math.max(0, Math.min(50_000_000, Number(saved.fileSize || 0))),
    mimeType: clampStr(saved.mimeType, 140, 'text/plain') || 'text/plain',
    category: VALID_CATEGORIES.has(saved.category) ? saved.category : 'other',
    uploadedAt: clampStr(saved.uploadedAt, 40, new Date().toISOString()),
    wordCount: Math.max(0, Math.min(5_000_000, Number(saved.wordCount || 0))),
    charCount: Math.max(0, Math.min(5_000_000, Number(saved.charCount || 0))),
    readingTimeMinutes: Math.max(0, Math.min(10_000, Number(saved.readingTimeMinutes || 0))),
    analysis: sanitizeAnalysis(saved.analysis),
    translations: sanitizeTranslations(saved.translations),
    qaHistory: sanitizeQaHistory(saved.qaHistory),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (saved.sourceKind && VALID_SOURCES.has(saved.sourceKind)) {
    payload.sourceKind = saved.sourceKind;
  }
  if (typeof saved.creditsEarned === 'number') {
    payload.creditsEarned = Math.max(0, Math.min(500, Math.floor(saved.creditsEarned)));
  }

  try {
    await setDoc(doc(db, 'users', safeUid, 'documents', safeDocId), payload);
    return { ...saved, id: safeDocId, isSample: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateUserDocumentMeta(
  uid: string,
  docId: string,
  updates: {
    translations: Record<string, TranslationRecord>;
    qaHistory: QaMessage[];
  }
): Promise<void> {
  const safeUid = toSafeId(uid);
  const safeDocId = toSafeId(docId);
  const docPath = `users/${safeUid}/documents/${safeDocId}`;

  try {
    await updateDoc(doc(db, 'users', safeUid, 'documents', safeDocId), {
      translations: sanitizeTranslations(updates.translations),
      qaHistory: sanitizeQaHistory(updates.qaHistory),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteUserDocument(uid: string, docId: string): Promise<void> {
  const safeUid = toSafeId(uid);
  const safeDocId = toSafeId(docId);
  const docPath = `users/${safeUid}/documents/${safeDocId}`;

  try {
    await deleteDoc(doc(db, 'users', safeUid, 'documents', safeDocId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
