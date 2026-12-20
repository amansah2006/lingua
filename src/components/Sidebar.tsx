import {
  Search,
  Trash2,
  Plus,
  Volume2,
  FileText,
  X,
  LogIn,
  LogOut,
  History,
  MessageSquare,
  Globe,
  Mic,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { FileCategory, SavedDocument } from '../types/document';
import { formatCategoryLabel, formatFileSize } from '../utils/fileTypes';
import {
  UI_LANGUAGE_OPTIONS,
  getUiDirection,
  getUiStrings,
  type UiLanguageCode,
} from '../i18n/uiStrings';

export type WorkspaceView = 'workspace' | 'chat' | 'research' | 'live' | 'tts' | 'history';

interface SidebarProps {
  documents: SavedDocument[];
  activeDocId: string | null;
  activeView: WorkspaceView;
  uiLanguage: UiLanguageCode;
  searchQuery: string;
  categoryFilter: 'all' | FileCategory;
  isOpenMobile: boolean;
  user: User | null;
  authReady: boolean;
  isSyncing: boolean;
  onUiLanguageChange: (lang: UiLanguageCode) => void;
  onCloseMobile: () => void;
  onSearchChange: (q: string) => void;
  onCategoryFilterChange: (filter: 'all' | FileCategory) => void;
  onSelectDocument: (id: string) => void;
  onDeleteDocument: (id: string) => void;
  onNewUpload: () => void;
  onOpenChat: () => void;
  onOpenResearch: () => void;
  onOpenLiveStudio: () => void;
  onOpenTtsStudio: () => void;
  onOpenHistory: () => void;
  onOpenSignIn: () => void;
  onSignOut: () => void;
}

export function Sidebar({
  documents,
  activeDocId,
  activeView,
  uiLanguage,
  searchQuery,
  categoryFilter,
  isOpenMobile,
  user,
  authReady,
  isSyncing,
  onUiLanguageChange,
  onCloseMobile,
  onSearchChange,
  onCategoryFilterChange,
  onSelectDocument,
  onDeleteDocument,
  onNewUpload,
  onOpenChat,
  onOpenResearch,
  onOpenLiveStudio,
  onOpenTtsStudio,
  onOpenHistory,
  onOpenSignIn,
  onSignOut,
}: SidebarProps) {
  const query = searchQuery.trim().toLowerCase();
  const filteredDocs = documents.filter((doc) => {
    const matchesCat = categoryFilter === 'all' || doc.category === categoryFilter;
    const matchesQuery =
      !query ||
      doc.fileName.toLowerCase().includes(query) ||
      doc.analysis.title.toLowerCase().includes(query) ||
      doc.analysis.detectedLanguage.toLowerCase().includes(query);
    return matchesCat && matchesQuery;
  });

  const t = getUiStrings(uiLanguage);
  const navDir = getUiDirection(uiLanguage);

  const FILTER_LABELS: Array<{ id: 'all' | FileCategory; label: string }> = [
    { id: 'all', label: t.filterAll },
    { id: 'document', label: t.filterDocs },
    { id: 'spreadsheet', label: t.filterData },
    { id: 'text', label: t.filterText },
  ];

  const content = (
    <div
      dir={navDir}
      className="flex h-full flex-col bg-white dark:bg-[#11151D] border-r border-slate-200 dark:border-slate-800"
    >
      {/* Primary brand mark */}
      <div className="flex h-14 items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800">
        <span className="text-[17px] font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          LinguaRead
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label={t.closeLibrary}
          className="lg:hidden p-2 -mr-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary navigation modes */}
      <nav aria-label="Workspace modes" className="p-3 space-y-1 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => {
            onNewUpload();
            onCloseMobile();
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeView === 'workspace' && !activeDocId
              ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
          }`}
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span className="truncate">{t.navNewAnalysis}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenChat();
            onCloseMobile();
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeView === 'chat'
              ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
          }`}
        >
          <MessageSquare className="w-4 h-4 shrink-0" />
          <span className="truncate">{t.navAiChat}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenResearch();
            onCloseMobile();
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeView === 'research'
              ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
          }`}
        >
          <Globe className="w-4 h-4 shrink-0" />
          <span className="truncate">{t.navWebResearch}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenLiveStudio();
            onCloseMobile();
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeView === 'live'
              ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
          }`}
        >
          <Mic className="w-4 h-4 shrink-0" />
          <span className="truncate">{t.navLiveVoice}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenTtsStudio();
            onCloseMobile();
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeView === 'tts'
              ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
          }`}
        >
          <Volume2 className="w-4 h-4 shrink-0" />
          <span className="truncate">{t.navReadAloud}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenHistory();
            onCloseMobile();
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeView === 'history'
              ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
          }`}
        >
          <History className="w-4 h-4 shrink-0" />
          <span className="truncate">{t.navHistory}</span>
        </button>
      </nav>

      {/* Library search & filters */}
      <div className="p-3 space-y-2.5 border-b border-slate-200 dark:border-slate-800">
        <div className="relative">
          <label htmlFor="library-search" className="sr-only">
            {t.filterPlaceholder}
          </label>
          <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="library-search"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t.filterPlaceholder}
            className="w-full h-9 ps-8 pe-3 text-xs bg-slate-50 dark:bg-[#0C0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
          />
        </div>

        <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-[#0C0F14] rounded-lg">
          {FILTER_LABELS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onCategoryFilterChange(opt.id)}
              className={`flex-1 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                categoryFilter === opt.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Document history list */}
      <div className="flex-1 overflow-y-auto p-2 space-y-0.5" data-testid="library-list">
        <div className="flex items-center justify-between px-2 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
          <span>{t.library}</span>
          <span className="font-mono tabular-nums">{filteredDocs.length}</span>
        </div>

        {filteredDocs.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            <FileText className="w-5 h-5 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
            {t.libraryEmpty}
          </div>
        ) : (
          filteredDocs.map((doc) => {
            const isSelected = activeView === 'workspace' && activeDocId === doc.id;
            return (
              <div
                key={doc.id}
                className={`group flex items-start gap-1 rounded-lg transition-colors ${
                  isSelected
                    ? 'bg-blue-50/80 dark:bg-blue-950/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectDocument(doc.id);
                    onCloseMobile();
                  }}
                  className="flex-1 min-w-0 text-left px-2.5 py-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-lg"
                >
                  <div
                    className={`text-[13px] font-medium truncate ${
                      isSelected
                        ? 'text-blue-900 dark:text-blue-200'
                        : 'text-slate-800 dark:text-slate-200'
                    }`}
                    dir={doc.analysis.direction}
                  >
                    {doc.analysis.title}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    <span>{doc.analysis.detectedLanguage}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatCategoryLabel(doc.category)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatFileSize(doc.fileSize)}</span>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteDocument(doc.id)}
                  aria-label={`Delete ${doc.analysis.title}`}
                  className="mt-2 mr-1.5 p-1.5 rounded-md text-slate-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-all"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Navigation / Menu Language setting */}
      <div className="px-3 py-2.5 border-t border-slate-200 dark:border-slate-800 shrink-0">
        <label className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span>{t.interfaceLanguage}</span>
          </span>
          <select
            aria-label={t.interfaceLanguage}
            value={uiLanguage}
            onChange={(e) => onUiLanguageChange(e.target.value as UiLanguageCode)}
            className="h-7 max-w-[126px] px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0C0F14] text-[11px] font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
          >
            {UI_LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.nativeLabel}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Account footer */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
        {!authReady ? (
          <div className="h-10 rounded-lg bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
        ) : user ? (
          <div className="flex items-center gap-2.5">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Account avatar'}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-[#1E3A8A] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                {user.displayName || t.signedIn}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isSyncing ? t.syncingLibrary : user.email || t.signedIn}
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              aria-label={t.signOut}
              title={t.signOut}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onOpenSignIn();
            }}
            className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0C0F14] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <LogIn className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t.signInSync}</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-[268px] shrink-0 h-screen sticky top-0">
        {content}
      </aside>

      {/* Mobile slide-over drawer */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            aria-hidden="true"
            onClick={onCloseMobile}
          />
          <aside className="relative w-[280px] max-w-[85vw] h-full z-10 shadow-xl">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
