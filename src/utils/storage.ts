import type { CreditWallet, SavedDocument } from '../types/document';
import { createInitialGuestWallet } from './credits';

const DOCS_STORAGE_KEY = 'linguaread_documents_v1';
const THEME_STORAGE_KEY = 'linguaread_theme_v1';
const WALLET_STORAGE_KEY = 'linguaread_wallet_v1';

export function loadSavedDocuments(): SavedDocument[] {
  try {
    const raw = window.localStorage.getItem(DOCS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveDocuments(docs: SavedDocument[]): void {
  try {
    // Keep up to 30 documents in localStorage to stay comfortably under quota
    const trimmed = docs.slice(0, 30);
    window.localStorage.setItem(DOCS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadGuestWallet(): CreditWallet {
  try {
    const raw = window.localStorage.getItem(WALLET_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CreditWallet>;
      if (
        typeof parsed.balance === 'number' &&
        typeof parsed.lifetimeEarned === 'number' &&
        Array.isArray(parsed.transactions)
      ) {
        return {
          balance: Math.max(0, Math.min(1_000_000, Math.floor(parsed.balance))),
          lifetimeEarned: Math.max(0, Math.min(1_000_000, Math.floor(parsed.lifetimeEarned))),
          transactions: parsed.transactions.slice(0, 100),
        };
      }
    }
  } catch {
    // Fallback to initial guest wallet
  }
  return createInitialGuestWallet();
}

export function saveGuestWallet(wallet: CreditWallet): void {
  try {
    const trimmed: CreditWallet = {
      balance: Math.max(0, Math.min(1_000_000, Math.floor(wallet.balance))),
      lifetimeEarned: Math.max(0, Math.min(1_000_000, Math.floor(wallet.lifetimeEarned))),
      transactions: wallet.transactions.slice(0, 100),
    };
    window.localStorage.setItem(WALLET_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadThemePreference(): 'light' | 'dark' {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'dark' || raw === 'light') return raw;
  } catch {
    // Fallback below
  }
  return 'light';
}

export function saveThemePreference(theme: 'light' | 'dark'): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}
