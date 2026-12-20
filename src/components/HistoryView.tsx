import { useMemo, useState } from 'react';
import {
  FileText,
  Globe,
  Trash2,
  ArrowUpRight,
  Search,
  LogIn,
  Languages,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { SavedDocument, SourceKind } from '../types/document';
import { computeHistoryStats } from '../utils/historyExport';
import { formatCategoryLabel, formatFileSize } from '../utils/fileTypes';

interface HistoryViewProps {
  documents: SavedDocument[];
  user: User | null;
  onSelectDocument: (id: string) => void;
  onDeleteDocument: (id: string) => void;
  onOpenSignIn: () => void;
}

type OriginFilter = 'all' | 'file' | 'url' | 'paste';

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function getSourceLabel(kind?: SourceKind, isSample?: boolean): string {
  if (isSample) return 'Sample';
  if (kind === 'url') return 'Web Scrape';
  if (kind === 'paste') return 'Pasted Text';
  return 'File Upload';
}

export function HistoryView({
  documents,
  user,
  onSelectDocument,
  onDeleteDocument,
  onOpenSignIn,
}: HistoryViewProps) {
  const [originFilter, setOriginFilter] = useState<OriginFilter>('all');
  const [search, setSearch] = useState('');

  const stats = useMemo(() => computeHistoryStats(documents), [documents]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((doc) => {
      const effectiveKind: OriginFilter =
        doc.sourceKind === 'url' || Boolean(doc.analysis.sourceUrl)
          ? 'url'
          : doc.sourceKind === 'paste'
          ? 'paste'
          : 'file';
      if (originFilter !== 'all' && effectiveKind !== originFilter) return false;
      if (!q) return true;
      return (
        doc.analysis.title.toLowerCase().includes(q) ||
        doc.fileName.toLowerCase().includes(q) ||
        doc.analysis.detectedLanguage.toLowerCase().includes(q)
      );
    });
  }, [documents, originFilter, search]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-8 space-y-8">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            History
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Review every analyzed file, scraped webpage, translation, and Q&amp;A session.
          </p>
        </div>

        {!user && (
          <button
            type="button"
            onClick={onOpenSignIn}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign in to sync history</span>
          </button>
        )}
      </header>

      {/* Summary metrics */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <FileText className="w-3.5 h-3.5" />
            <span>Items in Library</span>
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {stats.totalDocs}
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Globe className="w-3.5 h-3.5" />
            <span>Web Scrapes</span>
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {stats.webScrapesCount}
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Languages className="w-3.5 h-3.5" />
            <span>Languages Explored</span>
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {stats.languagesCount}
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Translations Saved</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {stats.translationsCount}
          </div>
        </div>
      </section>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        {user
          ? 'Your document history, translations, and Q&A threads are synced to your account.'
          : 'History is stored locally in this browser. Sign in to sync your analyzed documents across devices.'}
      </p>

      {/* Filters & Search */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-0.5 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg text-xs">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'file', label: 'Files' },
                { id: 'url', label: 'Web Scrapes' },
                { id: 'paste', label: 'Text' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setOriginFilter(f.id)}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                  originFilter === f.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#141821] dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search history..."
              aria-label="Search history"
              className="w-full h-9 ps-8 pe-3 text-xs bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            />
          </div>
        </div>

        {/* Clean history table */}
        <div className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {filteredDocs.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No items match your current filter.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#0C0F14]/50">
                  <th className="py-3 px-4 font-medium">Document</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Source</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Language</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap text-right">Words</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredDocs.map((doc) => (
                  <tr
                    key={doc.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-3 px-4 max-w-xs">
                      <button
                        type="button"
                        onClick={() => onSelectDocument(doc.id)}
                        className="text-left group focus:outline-none"
                      >
                        <div
                          className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-400 truncate max-w-[260px]"
                          dir={doc.analysis.direction}
                        >
                          {doc.analysis.title}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate max-w-[260px]">
                          {formatCategoryLabel(doc.category)} · {formatFileSize(doc.fileSize)} ·{' '}
                          {formatShortDate(doc.uploadedAt)}
                        </div>
                      </button>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {getSourceLabel(doc.sourceKind, doc.isSample)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {doc.analysis.detectedLanguage}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 text-right whitespace-nowrap">
                      {doc.wordCount.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSelectDocument(doc.id)}
                          aria-label={`Open ${doc.analysis.title}`}
                          className="p-1.5 rounded-md text-slate-500 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                        >
                          <ArrowUpRight className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteDocument(doc.id)}
                          aria-label={`Delete ${doc.analysis.title}`}
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
