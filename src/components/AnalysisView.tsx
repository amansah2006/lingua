import { useState } from 'react';
import {
  Volume2,
  Copy,
  Check,
  Languages,
  Send,
  Loader2,
  Download,
  AlertCircle,
  ExternalLink,
  FileJson,
} from 'lucide-react';
import type { QaMessage, SavedDocument, TranslationRecord } from '../types/document';
import { ANALYSIS_FOCUS_OPTIONS, SUPPORTED_TARGET_LANGUAGES } from '../types/document';
import { formatCategoryLabel, formatFileSize, sanitizeFileName } from '../utils/fileTypes';
import { LRC_SYMBOL, formatTableAsCsv } from '../utils/credits';

interface AnalysisViewProps {
  doc: SavedDocument;
  onTranslate: (targetLanguage: string, targetCode: string) => Promise<void>;
  onAskQuestion: (question: string) => Promise<void>;
  onSpeak: (title: string, text: string, languageCode: string) => void;
  isTranslating: boolean;
  translationError: string | null;
  isAsking: boolean;
  askError: string | null;
  onClearTranslationError: () => void;
  onClearAskError: () => void;
}

type ActiveTab = 'overview' | 'text' | 'ask' | 'scrape';

export function AnalysisView({
  doc,
  onTranslate,
  onAskQuestion,
  onSpeak,
  isTranslating,
  translationError,
  isAsking,
  askError,
  onClearTranslationError,
  onClearAskError,
}: AnalysisViewProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [selectedLangCode, setSelectedLangCode] = useState<string>(() =>
    doc.analysis.languageCode === 'en' ? 'es' : 'en'
  );
  const [questionInput, setQuestionInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeTranslation: TranslationRecord | undefined = doc.translations[selectedLangCode];
  const selectedLangMeta =
    SUPPORTED_TARGET_LANGUAGES.find((l) => l.code === selectedLangCode) ||
    SUPPORTED_TARGET_LANGUAGES[0];

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
    } catch {
      // Clipboard may be restricted in headless contexts
    }
  };

  const handleExportMarkdown = () => {
    const { analysis } = doc;
    const lines = [
      `# ${analysis.title}`,
      '',
      `Source: ${analysis.sourceUrl || doc.fileName} | Language: ${analysis.detectedLanguage} (${analysis.script}) | Type: ${analysis.documentType}`,
      '',
      '## Summary',
      analysis.summary,
      '',
    ];
    if (analysis.keyFigures && analysis.keyFigures.length > 0) {
      lines.push(
        '## Key Figures',
        ...analysis.keyFigures.map((f) => `- **${f.value}** — ${f.label}`),
        ''
      );
    }
    lines.push('## Key Takeaways', ...analysis.keyTakeaways.map((k) => `- ${k}`), '');
    if (analysis.outline && analysis.outline.length > 0) {
      lines.push(
        '## Section Outline',
        ...analysis.outline.map((o) => `### ${o.heading}\n${o.summary}`),
        ''
      );
    }
    if (analysis.actionItems.length > 0) {
      lines.push('## Action Items', ...analysis.actionItems.map((a) => `- ${a}`), '');
    }
    if (analysis.credibilityNotes && analysis.credibilityNotes.length > 0) {
      lines.push('## Credibility & Review Notes', ...analysis.credibilityNotes.map((c) => `- ${c}`), '');
    }
    if (analysis.entities.length > 0) {
      lines.push(
        '## Key Entities & Terms',
        ...analysis.entities.map((e) => `- **${e.term}** (${e.category}): ${e.context}`),
        ''
      );
    }
    lines.push('## Extracted Text', '', analysis.extractedText);

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFileName(analysis.title)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFileName(doc.analysis.title)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadCsv = (caption: string, headers: string[], rows: string[][]) => {
    const csv = formatTableAsCsv(headers, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFileName(caption || 'table-export')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleAskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = questionInput.trim();
    if (!q || isAsking) return;
    setQuestionInput('');
    await onAskQuestion(q);
  };

  const { analysis } = doc;
  const focusLabel = ANALYSIS_FOCUS_OPTIONS.find((f) => f.id === analysis.focusMode)?.label;
  const webScrape = analysis.webScrape;
  const suggestedPrompts =
    analysis.suggestedQuestions && analysis.suggestedQuestions.length > 0
      ? analysis.suggestedQuestions
      : [
          'What are the main dates or deadlines?',
          'Summarize the risks or obligations.',
          'List the most important figures.',
        ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
      {/* Document heading and clean unboxed metadata */}
      <header className="pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>{analysis.detectedLanguage}</span>
              <span aria-hidden="true">·</span>
              <span>{analysis.script}</span>
              <span aria-hidden="true">·</span>
              <span>{analysis.documentType}</span>
              <span aria-hidden="true">·</span>
              <span>{formatCategoryLabel(doc.category)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatFileSize(doc.fileSize)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{doc.wordCount.toLocaleString()} words</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{doc.readingTimeMinutes} min read</span>
            </div>

            <h1
              className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 leading-snug [text-wrap:balance]"
              dir={analysis.direction}
            >
              {analysis.title}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-mono">
              <span className="truncate">{doc.fileName}</span>
              {analysis.sourceUrl && (
                <a
                  href={analysis.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 hover:underline font-sans"
                >
                  <span>Source page</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onSpeak(`${analysis.title} — Summary`, analysis.summary, 'en')
              }
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-xs font-medium transition-colors whitespace-nowrap"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Listen to Summary</span>
            </button>
            <button
              type="button"
              onClick={handleExportMarkdown}
              aria-label="Export analysis as Markdown"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141821] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">.md</span>
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              aria-label="Export analysis as JSON"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141821] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">.json</span>
            </button>
          </div>
        </div>

        {analysis.warnings && analysis.warnings.length > 0 && (
          <div className="mt-4 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 rounded-lg px-3.5 py-2.5">
            {analysis.warnings.join(' ')}
          </div>
        )}

        {/* Section tab bar */}
        <div
          role="tablist"
          aria-label="Document analysis sections"
          className="mt-6 flex items-center gap-6 overflow-x-auto -mb-6"
        >
          {(
            [
              { id: 'overview' as const, label: 'Overview & Insights' },
              { id: 'text' as const, label: 'Full Text & Translate' },
              {
                id: 'ask' as const,
                label: `Ask Document${doc.qaHistory.length ? ` (${doc.qaHistory.length})` : ''}`,
              },
              ...(webScrape ? [{ id: 'scrape' as const, label: 'Web Scrape Data' }] : []),
            ]
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[#1E3A8A] text-slate-900 dark:border-blue-400 dark:text-slate-100'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Tab Panel 1: Overview & Insights */}
      {activeTab === 'overview' && (
        <div className="pt-8 space-y-8">
          {/* Key Figures strip */}
          {analysis.keyFigures && analysis.keyFigures.length > 0 && (
            <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {analysis.keyFigures.slice(0, 6).map((fig, idx) => (
                <div
                  key={idx}
                  className="rounded-lg bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 p-3.5"
                >
                  <div className="font-mono text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums truncate">
                    {fig.value}
                  </div>
                  <div className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                    {fig.label}
                  </div>
                </div>
              ))}
            </section>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-8 space-y-8">
              <section>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Executive Summary
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleCopy('summary', analysis.summary)}
                    className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                  >
                    {copiedId === 'summary' ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="font-serif text-[17px] leading-[1.7] text-slate-800 dark:text-slate-200 max-w-[68ch]">
                  {analysis.summary}
                </p>
              </section>

              <section className="pt-6 border-t border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                  Key Takeaways
                </h2>
                <ul className="space-y-2.5">
                  {analysis.keyTakeaways.map((point, idx) => (
                    <li
                      key={idx}
                      className="flex gap-3 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300"
                    >
                      <span className="font-mono text-xs text-slate-400 mt-1.5 tabular-nums shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </section>

              {analysis.outline && analysis.outline.length > 0 && (
                <section className="pt-6 border-t border-slate-200 dark:border-slate-800">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                    Structured Outline
                  </h2>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {analysis.outline.map((sec, idx) => (
                      <div key={idx} className="py-3 first:pt-0">
                        <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {sec.heading}
                        </h3>
                        <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                          {sec.summary}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {analysis.actionItems.length > 0 && (
                <section className="pt-6 border-t border-slate-200 dark:border-slate-800">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                    Action Items &amp; Obligations
                  </h2>
                  <ul className="space-y-2">
                    {analysis.actionItems.map((item, idx) => (
                      <li
                        key={idx}
                        className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 pb-2 border-b border-slate-100 dark:border-slate-800/70 last:border-b-0"
                      >
                        {item}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {analysis.credibilityNotes && analysis.credibilityNotes.length > 0 && (
                <section className="pt-6 border-t border-slate-200 dark:border-slate-800">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                    Credibility &amp; Review Notes
                  </h2>
                  <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
                    {analysis.credibilityNotes.map((note, idx) => (
                      <li key={idx} className="pb-2 border-b border-slate-100 dark:border-slate-800/70 last:border-b-0">
                        {note}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>

            {/* Right editorial ledger */}
            <aside className="lg:col-span-4 space-y-6">
              <dl className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800 text-sm">
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Language</dt>
                  <dd className="text-slate-900 dark:text-slate-100 font-medium text-right">
                    {analysis.detectedLanguage}
                  </dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Direction</dt>
                  <dd className="text-slate-900 dark:text-slate-100 font-mono text-xs uppercase self-center">
                    {analysis.direction}
                  </dd>
                </div>
                {focusLabel && (
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Focus Mode</dt>
                    <dd className="text-slate-900 dark:text-slate-100 text-right">{focusLabel}</dd>
                  </div>
                )}
                {analysis.sentiment && (
                  <div className="py-3">
                    <div className="flex justify-between gap-4">
                      <dt className="text-slate-500 dark:text-slate-400">Sentiment</dt>
                      <dd className="text-slate-900 dark:text-slate-100 font-medium text-right">
                        {analysis.sentiment}
                      </dd>
                    </div>
                    {analysis.sentimentNote && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {analysis.sentimentNote}
                      </p>
                    )}
                  </div>
                )}
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Tone</dt>
                  <dd className="text-slate-900 dark:text-slate-100 text-right">{analysis.tone}</dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Complexity</dt>
                  <dd className="text-slate-900 dark:text-slate-100 text-right">
                    {analysis.complexity}
                  </dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Topics</dt>
                  <dd className="text-slate-900 dark:text-slate-100 text-right">
                    {analysis.topics.join(' · ')}
                  </dd>
                </div>
                {doc.creditsEarned ? (
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Reward Earned</dt>
                    <dd className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 text-right">
                      +{doc.creditsEarned} {LRC_SYMBOL}
                    </dd>
                  </div>
                ) : null}
              </dl>

              {analysis.entities.length > 0 && (
                <section>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                    Key Terms &amp; Entities
                  </h2>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
                    {analysis.entities.map((entity, idx) => (
                      <div key={idx} className="py-2.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                          <span
                            className="text-sm font-medium text-slate-900 dark:text-slate-100"
                            dir={analysis.direction}
                          >
                            {entity.term}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                            {entity.category}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                          {entity.context}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </aside>
          </div>
        </div>
      )}

      {/* Tab Panel 2: Full Text & Translation */}
      {activeTab === 'text' && (
        <div className="pt-6 space-y-5">
          {/* Translation controls bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <Languages className="w-4 h-4 shrink-0" />
              <label htmlFor="translate-target" className="whitespace-nowrap">
                Translate to
              </label>
              <select
                id="translate-target"
                value={selectedLangCode}
                onChange={(e) => {
                  setSelectedLangCode(e.target.value);
                  onClearTranslationError();
                }}
                className="h-8 px-2.5 bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              >
                {SUPPORTED_TARGET_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label} ({lang.nativeLabel})
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={isTranslating}
                onClick={() => onTranslate(selectedLangMeta.label, selectedLangMeta.code)}
                className="h-8 px-3.5 rounded-md bg-[#1E3A8A] hover:bg-[#1E40AF] disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                {isTranslating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{activeTranslation ? 'Re-translate' : 'Translate'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                onSpeak(
                  `${analysis.title} — Original`,
                  analysis.extractedText,
                  analysis.languageCode
                )
              }
              className="h-8 px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141821] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Read Original Aloud</span>
            </button>
          </div>

          {translationError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="flex-1">{translationError}</span>
              <button
                type="button"
                onClick={onClearTranslationError}
                className="underline underline-offset-2"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Side-by-side original & translation */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <article className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Original · {analysis.detectedLanguage}
                </h2>
                <button
                  type="button"
                  onClick={() => handleCopy('orig', analysis.extractedText)}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 inline-flex items-center gap-1"
                >
                  {copiedId === 'orig' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === 'orig' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <div
                dir={analysis.direction}
                className={`font-serif text-[16px] leading-[1.8] text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words ${
                  doc.category === 'spreadsheet' ? 'font-mono text-[13px]' : ''
                }`}
              >
                {analysis.extractedText}
              </div>
            </article>

            <article className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Translation · {selectedLangMeta.label}
                </h2>
                {activeTranslation && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        onSpeak(
                          `${analysis.title} (${selectedLangMeta.label})`,
                          activeTranslation.translatedText,
                          activeTranslation.targetCode
                        )
                      }
                      className="text-xs text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 font-medium whitespace-nowrap"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>Listen</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy('trans', activeTranslation.translatedText)}
                      className="text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 inline-flex items-center gap-1"
                    >
                      {copiedId === 'trans' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === 'trans' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                )}
              </div>

              {isTranslating ? (
                <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-5 h-5 mx-auto mb-2 animate-spin text-blue-700 dark:text-blue-400" />
                  Translating into {selectedLangMeta.label}...
                </div>
              ) : activeTranslation ? (
                <div
                  dir={activeTranslation.direction}
                  className="font-serif text-[16px] leading-[1.8] text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words"
                >
                  {activeTranslation.translatedText}
                </div>
              ) : (
                <div className="py-12 text-center">
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Click Translate above to generate a faithful {selectedLangMeta.label} version.
                  </p>
                </div>
              )}
            </article>
          </div>
        </div>
      )}

      {/* Tab Panel 3: Ask Document */}
      {activeTab === 'ask' && (
        <div className="pt-6 max-w-3xl space-y-6">
          {askError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="flex-1">{askError}</span>
              <button
                type="button"
                onClick={onClearAskError}
                className="underline underline-offset-2"
              >
                Dismiss
              </button>
            </div>
          )}

          {doc.qaHistory.length === 0 ? (
            <div className="py-8 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Ask questions about this document
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Ask in any language — answers are grounded strictly in the source content.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {suggestedPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => setQuestionInput(prompt)}
                    className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141821] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors text-left"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {doc.qaHistory.map((msg: QaMessage) => (
                <div key={msg.id} className="py-4">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                      {msg.role === 'user' ? 'Your Question' : 'Answer'}
                    </span>
                    {msg.role === 'assistant' && (
                      <button
                        type="button"
                        onClick={() => onSpeak('Document Answer', msg.content, 'en')}
                        className="inline-flex items-center gap-1 text-xs text-blue-700 dark:text-blue-400 hover:underline font-medium"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>Read aloud</span>
                      </button>
                    )}
                  </div>
                  <p className="text-[15px] leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                    {msg.content}
                  </p>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleAskSubmit} className="flex items-center gap-2 pt-2">
            <label htmlFor="ask-input" className="sr-only">
              Ask a question about this document
            </label>
            <input
              id="ask-input"
              type="text"
              value={questionInput}
              onChange={(e) => setQuestionInput(e.target.value)}
              placeholder="Ask anything about this document..."
              className="flex-1 min-w-0 h-11 px-4 text-sm bg-white dark:bg-[#141821] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={isAsking || !questionInput.trim()}
              className="h-11 px-5 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              {isAsking ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>Ask</span>
            </button>
          </form>
        </div>
      )}

      {/* Tab Panel 4: Structured Web Scrape Data */}
      {activeTab === 'scrape' && webScrape && (
        <div className="pt-8 space-y-8">
          {/* Metadata table */}
          <section>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Page Metadata
            </h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800 text-xs">
              {[
                { label: 'Scraped URL', value: webScrape.url },
                { label: 'HTML Language', value: webScrape.lang || 'Not declared' },
                { label: 'Author', value: webScrape.author || 'Not specified' },
                { label: 'Published', value: webScrape.publishedDate || 'Not specified' },
                { label: 'Canonical URL', value: webScrape.canonicalUrl || 'None' },
                {
                  label: 'Structure',
                  value: `${webScrape.wordCount.toLocaleString()} words · ${webScrape.paragraphCount} paragraphs`,
                },
              ].map((row) => (
                <div key={row.label} className="py-2.5 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">{row.label}</dt>
                  <dd className="text-slate-900 dark:text-slate-100 font-mono text-right truncate">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
            {webScrape.description && (
              <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
                {webScrape.description}
              </p>
            )}
          </section>

          {/* Heading Hierarchy */}
          {webScrape.headings.length > 0 && (
            <section>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Heading Outline ({webScrape.headings.length})
              </h2>
              <ul className="space-y-1.5 text-sm">
                {webScrape.headings.map((h, idx) => (
                  <li
                    key={idx}
                    style={{ paddingLeft: `${Math.max(0, h.level - 1) * 16}px` }}
                    className="flex items-baseline gap-2 text-slate-700 dark:text-slate-300"
                  >
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">H{h.level}</span>
                    <span>{h.text}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Extracted Tables */}
          {webScrape.tables.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Extracted Tables ({webScrape.tables.length})
              </h2>
              {webScrape.tables.map((t, idx) => (
                <div
                  key={idx}
                  className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 overflow-hidden"
                >
                  <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {t.caption || `Table ${idx + 1}`}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleDownloadCsv(t.caption || `table-${idx + 1}`, t.headers, t.rows)
                      }
                      className="text-blue-700 dark:text-blue-400 hover:underline font-medium"
                    >
                      Download CSV
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      {t.headers.length > 0 && (
                        <thead className="bg-slate-50 dark:bg-[#0C0F14] border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            {t.headers.map((h, ci) => (
                              <th key={ci} className="px-3 py-2 font-medium text-slate-700 dark:text-slate-300">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                      )}
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {t.rows.map((row, ri) => (
                          <tr key={ri}>
                            {row.map((cell, ci) => (
                              <td key={ci} className="px-3 py-2 text-slate-600 dark:text-slate-400">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* Extracted Links */}
          {webScrape.links.length > 0 && (
            <section>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Extracted Links ({webScrape.links.length})
              </h2>
              <div className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {webScrape.links.map((link, idx) => (
                  <div key={idx} className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs">
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-700 dark:text-blue-400 hover:underline truncate inline-flex items-center gap-1 min-w-0"
                    >
                      <span className="truncate">{link.text}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">
                      {link.isExternal ? 'External' : 'Internal'}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
