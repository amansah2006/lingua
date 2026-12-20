import type { SavedDocument } from '../types/document';
import { isValidUiLanguage, type UiLanguageCode } from '../i18n/uiStrings';

const DOCS_STORAGE_KEY = 'linguaread_documents_v1';
const THEME_STORAGE_KEY = 'linguaread_theme_v1';
const UI_LANG_STORAGE_KEY = 'linguaread_ui_lang_v1';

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

export function loadUiLanguage(): UiLanguageCode {
  try {
    const raw = window.localStorage.getItem(UI_LANG_STORAGE_KEY);
    if (raw && isValidUiLanguage(raw)) return raw;
  } catch {
    // Fallback to English
  }
  return 'en';
}

export function saveUiLanguage(lang: UiLanguageCode): void {
  try {
    window.localStorage.setItem(UI_LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors
  }
}
