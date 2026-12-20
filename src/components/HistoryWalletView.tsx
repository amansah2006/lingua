import { useMemo, useState } from 'react';
import {
  Coins,
  FileText,
  Globe,
  History,
  LogIn,
  Search,
  Trash2,
  Type,
  ArrowUpRight,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CreditWallet, SavedDocument, SourceKind } from '../types/document';
import {
  LRC_REWARDS,
  LRC_SYMBOL,
  computeHistoryStats,
  computeLrcTier,
  formatLrc,
} from '../utils/credits';
import { formatCategoryLabel, formatFileSize } from '../utils/fileTypes';

interface HistoryWalletViewProps {
  documents: SavedDocument[];
  wallet: CreditWallet;
  user: User | null;
  onSelectDocument: (id: string) => void;
  onDeleteDocument: (id: string) => void;
  onOpenSignIn: () => void;
}

function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

function getDocOrigin(doc: SavedDocument): SourceKind {
  if (doc.sourceKind) return doc.sourceKind;
  if (doc.isSample) return 'sample';
  if (doc.analysis.webScrape || doc.analysis.sourceUrl) return 'url';
  return 'file';
}

function OriginLabel({ kind }: { kind: SourceKind }) {
  if (kind === 'url') {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
        <Globe className="w-3.5 h-3.5 text-slate-400" />
        Web Scrape
      </span>
    );
  }
  if (kind === 'paste') {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
        <Type className="w-3.5 h-3.5 text-slate-400" />
        Text
      </span>
    );
  }
  if (kind === 'sample') {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
        <FileText className="w-3.5 h-3.5 text-slate-400" />
        Sample
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
      <FileText className="w-3.5 h-3.5 text-slate-400" />
      File
    </span>
  );
}

const REWARD_GUIDE = [
  { key: 'analyze_url', label: 'Scrape & analyze a website link' },
  { key: 'analyze_file', label: 'Analyze any uploaded file' },
  { key: 'analyze_text', label: 'Analyze pasted multilingual text' },
  { key: 'translate', label: 'Translate a document into a new language' },
  { key: 'quick_scrape', label: 'Run a quick web scrape preview' },
  { key: 'ask_question', label: 'Ask a grounded follow-up question' },
  { key: 'tts_listen', label: 'Listen with Read Aloud playback' },
] as const;

export function HistoryWalletView({
  documents,
  wallet,
  user,
  onSelectDocument,
  onDeleteDocument,
  onOpenSignIn,
}: HistoryWalletViewProps) {
  const [activeTab, setActiveTab] = useState<'history' | 'credits'>('history');
  const [query, setQuery] = useState('');
  const [originFilter, setOriginFilter] = useState<'all' | 'file' | 'url' | 'paste'>('all');

  const stats = useMemo(() => computeHistoryStats(documents), [documents]);
  const tier = useMemo(() => computeLrcTier(wallet.lifetimeEarned), [wallet.lifetimeEarned]);

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return documents
      .filter((doc) => {
        const origin = getDocOrigin(doc);
        const matchesOrigin = originFilter === 'all' || origin === originFilter;
        const matchesQuery =
          !q ||
          doc.analysis.title.toLowerCase().includes(q) ||
          doc.fileName.toLowerCase().includes(q) ||
          doc.analysis.detectedLanguage.toLowerCase().includes(q) ||
          (doc.analysis.sourceUrl || '').toLowerCase().includes(q);
        return matchesOrigin && matchesQuery;
      })
      .sort((a, b) => (b.uploadedAt || '').localeCompare(a.uploadedAt || ''));
  }, [documents, query, originFilter]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-8">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            History &amp; LinguaRead Credits
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Review every analyzed file and scraped webpage, and track your {LRC_SYMBOL} balance.
          </p>
        </div>

        {!user && (
          <button
            type="button"
            onClick={onOpenSignIn}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign in to sync &amp; claim +100 LRC</span>
          </button>
        )}
      </header>

      {/* Clean KPI strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Coins className="w-3.5 h-3.5" />
            <span>Available Balance</span>
          </div>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {wallet.balance.toLocaleString()} <span className="text-sm font-medium text-slate-500">{LRC_SYMBOL}</span>
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Lifetime Earned</div>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {wallet.lifetimeEarned.toLocaleString()} <span className="text-sm font-medium text-slate-500">{LRC_SYMBOL}</span>
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Items in Library</div>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {stats.totalDocs}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {stats.webScrapesCount} web · {stats.translationsCount} translations
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Languages Explored</div>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {stats.languagesCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {stats.totalWords.toLocaleString()} total words
          </div>
        </div>
      </section>

      {/* Rank progress strip */}
      <section className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Rank: {tier.name}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {tier.nextThreshold
              ? `${tier.creditsToNext.toLocaleString()} ${LRC_SYMBOL} to next rank (${tier.nextThreshold.toLocaleString()} ${LRC_SYMBOL})`
              : 'Highest rank reached'}
          </div>
        </div>
        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-[#1E3A8A] dark:bg-blue-500 transition-all duration-300"
            style={{ width: `${tier.progressPercent}%` }}
          />
        </div>
        <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
          {user
            ? 'Your history and LRC ledger are synced to your account.'
            : 'Guest wallet stored locally in this browser. Sign in to keep your LRC balance and history across devices.'}
        </p>
      </section>

      {/* Tab selector */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-6">
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`pb-3 text-sm font-medium border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'history'
              ? 'border-[#1E3A8A] text-slate-900 dark:border-blue-400 dark:text-slate-100'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <History className="w-4 h-4" />
          <span>Analysis History ({documents.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('credits')}
          className={`pb-3 text-sm font-medium border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'credits'
              ? 'border-[#1E3A8A] text-slate-900 dark:border-blue-400 dark:text-slate-100'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <Coins className="w-4 h-4" />
          <span>LRC Credit Ledger ({wallet.transactions.length})</span>
        </button>
      </div>

      {/* History Tab */}
      {activeTab === 'history' ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <label htmlFor="history-search" className="sr-only">
                Search analysis history
              </label>
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="history-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, URL, or language"
                className="w-full h-9 pl-8 pr-3 text-xs bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'file', label: 'Files' },
                  { id: 'url', label: 'Web Scrapes' },
                  { id: 'paste', label: 'Text' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setOriginFilter(opt.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    originFilter === opt.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#141821] dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {filteredDocs.length === 0 ? (
            <div className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              No history entries match your current filter.
            </div>
          ) : (
            <div className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[640px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Document</th>
                    <th className="py-3 px-3">Source</th>
                    <th className="py-3 px-3">Language</th>
                    <th className="py-3 px-3 text-right">Words</th>
                    <th className="py-3 px-3 text-right">Reward</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                  {filteredDocs.map((doc) => {
                    const origin = getDocOrigin(doc);
                    return (
                      <tr
                        key={doc.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 max-w-[300px]">
                          <button
                            type="button"
                            onClick={() => onSelectDocument(doc.id)}
                            className="w-full block text-left group focus:outline-none overflow-hidden"
                          >
                            <div
                              className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-400 truncate"
                              dir={doc.analysis.direction}
                            >
                              {doc.analysis.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                              {doc.analysis.sourceUrl || doc.fileName} · {formatCategoryLabel(doc.category)} · {formatFileSize(doc.fileSize)}
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <OriginLabel kind={origin} />
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {doc.analysis.detectedLanguage}
                        </td>
                        <td className="py-3 px-3 text-right text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {doc.wordCount.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 text-right text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {doc.creditsEarned ? `+${doc.creditsEarned} ${LRC_SYMBOL}` : '—'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onSelectDocument(doc.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <span>Open</span>
                              <ArrowUpRight className="w-3 h-3" />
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
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        /* LRC Credit Ledger Tab */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
              Recent Credit Activity
            </div>
            {wallet.transactions.length === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No credit transactions recorded yet. Analyze a document or scrape a website to start earning {LRC_SYMBOL}.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {wallet.transactions.map((tx) => (
                  <li key={tx.id} className="px-4 py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {tx.label}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {tx.referenceTitle} · {formatDateTime(tx.createdAt)}
                      </div>
                    </div>
                    <div className="text-sm font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                      +{formatLrc(tx.amount)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <aside className="lg:col-span-4 rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 p-4 h-fit">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              How to earn {LRC_SYMBOL}
            </h2>
            <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {REWARD_GUIDE.map((item) => (
                <div key={item.key} className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-600 dark:text-slate-400">{item.label}</dt>
                  <dd className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
                    +{LRC_REWARDS[item.key].amount} {LRC_SYMBOL}
                  </dd>
                </div>
              ))}
            </dl>
          </aside>
        </div>
      )}
    </div>
  );
}
