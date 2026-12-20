import { useState } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Play,
  Plus,
  Search,
  Trash2,
  Volume2,
} from 'lucide-react';
import { SUPPORTED_TARGET_LANGUAGES } from '../types/document';
import { MarkdownText } from './MarkdownText';

interface ResearchSource {
  url: string;
  title: string;
}

interface ResearchStepLog {
  step: number;
  total: number;
  query: string;
  status: 'running' | 'done';
  sourceCount?: number;
  summary?: string;
}

interface ResearchResult {
  topic: string;
  report: string;
  sources: ResearchSource[];
  queries: string[];
  language: string;
  completedAt: string;
}

interface ResearchViewProps {
  onSpeak: (title: string, text: string, languageCode: string) => void;
  onSaveReportAsDocument: (topic: string, report: string, language: string) => void;
}

const EXAMPLE_TOPICS = [
  'State of open-weight multilingual LLMs and OCR accuracy in 2026',
  'EU AI Act compliance milestones for document processing software',
  'Solar battery grid storage costs and adoption trends worldwide',
];

export function ResearchView({ onSpeak, onSaveReportAsDocument }: ResearchViewProps) {
  const [topic, setTopic] = useState('');
  const [language, setLanguage] = useState('English');
  const [reviewPlanFirst, setReviewPlanFirst] = useState(true);

  const [isPlanning, setIsPlanning] = useState(false);
  const [plannedAngle, setPlannedAngle] = useState<string | null>(null);
  const [plannedQueries, setPlannedQueries] = useState<string[]>([]);

  const [isRunning, setIsRunning] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [stepLogs, setStepLogs] = useState<ResearchStepLog[]>([]);
  const [result, setResult] = useState<ResearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedReport, setSavedReport] = useState(false);

  const runResearchStream = async (targetTopic: string, queries?: string[]) => {
    setError(null);
    setResult(null);
    setSavedReport(false);
    setStepLogs([]);
    setIsRunning(true);
    setStatusMessage('Initializing web research...');

    try {
      const res = await fetch('/api/research/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: targetTopic,
          language,
          queries: queries && queries.length > 0 ? queries : undefined,
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || 'Could not start web research.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() || '';

        for (const chunk of chunks) {
          const eventMatch = chunk.match(/^event:\s*(.+)$/m);
          const dataMatch = chunk.match(/^data:\s*(.+)$/m);
          if (!eventMatch || !dataMatch) continue;

          const eventName = eventMatch[1].trim();
          let payload: Record<string, unknown> = {};
          try {
            payload = JSON.parse(dataMatch[1]);
          } catch {
            continue;
          }

          if (eventName === 'status') {
            setStatusMessage(String(payload.message || 'Working...'));
          } else if (eventName === 'progress') {
            const step = Number(payload.step || 1);
            const total = Number(payload.total || 1);
            const query = String(payload.query || '');
            setStatusMessage(String(payload.message || `Searching (${step}/${total})...`));
            setStepLogs((prev) => [
              ...prev.filter((item) => item.step !== step),
              { step, total, query, status: 'running' },
            ]);
          } else if (eventName === 'step_done') {
            const step = Number(payload.step || 1);
            const total = Number(payload.total || 1);
            setStepLogs((prev) =>
              prev.map((item) =>
                item.step === step
                  ? {
                      step,
                      total,
                      query: item.query,
                      status: 'done',
                      sourceCount: Number(payload.sourceCount || 0),
                      summary: String(payload.summary || ''),
                    }
                  : item
              )
            );
          } else if (eventName === 'complete') {
            setResult({
              topic: String(payload.topic || targetTopic),
              report: String(payload.report || ''),
              sources: Array.isArray(payload.sources)
                ? (payload.sources as ResearchSource[])
                : [],
              queries: Array.isArray(payload.queries)
                ? payload.queries.map(String)
                : [],
              language: String(payload.language || language),
              completedAt: String(payload.completedAt || new Date().toISOString()),
            });
            setStatusMessage('Research complete.');
          } else if (eventName === 'error') {
            throw new Error(String(payload.error || 'Research run failed.'));
          }
        }
      }
    } catch (err) {
      setError((err as Error)?.message || 'Web research encountered an error.');
    } finally {
      setIsRunning(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = topic.trim();
    if (!trimmed || isPlanning || isRunning) return;

    if (!reviewPlanFirst) {
      setPlannedAngle(null);
      setPlannedQueries([]);
      await runResearchStream(trimmed);
      return;
    }

    setError(null);
    setResult(null);
    setIsPlanning(true);
    try {
      const res = await fetch('/api/research/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: trimmed, language }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not create research plan.');
      }
      setPlannedAngle(String(data.angle || ''));
      setPlannedQueries(Array.isArray(data.queries) ? data.queries.map(String) : [trimmed]);
    } catch (err) {
      setError((err as Error)?.message || 'Failed to plan research.');
    } finally {
      setIsPlanning(false);
    }
  };

  const handleExportMarkdown = () => {
    if (!result) return;
    const sourcesBlock =
      result.sources.length > 0
        ? `\n\n## Sources\n${result.sources
            .map((s, idx) => `${idx + 1}. [${s.title}](${s.url})`)
            .join('\n')}`
        : '';
    const content = `# ${result.topic}\n\n${result.report}${sourcesBlock}\n`;
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `linguaread-research-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Web Research Studio
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Multi-step research powered by Gemini Helium and live Google Search with cited sources.
        </p>
      </div>

      {/* Research input form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141821] space-y-4"
      >
        <div>
          <label
            htmlFor="research-topic"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
          >
            Research Question or Topic
          </label>
          <textarea
            id="research-topic"
            rows={3}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="e.g., Compare leading European renewable energy policies and 2026 grid storage targets..."
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-[#0C0F14] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <span>Report Language</span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C0F14] text-xs font-medium text-slate-800 dark:text-slate-200"
              >
                {SUPPORTED_TARGET_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.label}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={reviewPlanFirst}
                onChange={(e) => setReviewPlanFirst(e.target.checked)}
                className="rounded border-slate-300 text-[#1E3A8A] focus:ring-blue-600"
              />
              <span>Review search plan first</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={!topic.trim() || isPlanning || isRunning}
            className="h-9 px-4 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            {isPlanning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Building plan...</span>
              </>
            ) : (
              <>
                <Search className="w-3.5 h-3.5" />
                <span>{reviewPlanFirst ? 'Draft Research Plan' : 'Start Research'}</span>
              </>
            )}
          </button>
        </div>

        {/* Example topic starters */}
        {!result && plannedQueries.length === 0 && !isRunning && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
            {EXAMPLE_TOPICS.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setTopic(item)}
                className="text-left text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
              >
                {item}
              </button>
            ))}
          </div>
        )}
      </form>

      {error && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* Editable collaborative research plan */}
      {plannedQueries.length > 0 && !isRunning && !result && (
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141821] space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Proposed Search Plan
            </h2>
            {plannedAngle && (
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{plannedAngle}</p>
            )}
          </div>

          <div className="space-y-2">
            {plannedQueries.map((query, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="w-6 text-xs font-mono text-slate-400 text-right shrink-0">
                  {idx + 1}.
                </span>
                <input
                  type="text"
                  value={query}
                  onChange={(e) => {
                    const next = [...plannedQueries];
                    next[idx] = e.target.value;
                    setPlannedQueries(next);
                  }}
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-[#0C0F14] text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                />
                {plannedQueries.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove query ${idx + 1}`}
                    onClick={() =>
                      setPlannedQueries((prev) => prev.filter((_, itemIdx) => itemIdx !== idx))
                    }
                    className="p-2 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={plannedQueries.length >= 5}
              onClick={() => setPlannedQueries((prev) => [...prev, ''])}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add search angle</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPlannedQueries([]);
                  setPlannedAngle(null);
                }}
                className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  void runResearchStream(
                    topic.trim(),
                    plannedQueries.map((q) => q.trim()).filter(Boolean)
                  )
                }
                className="h-9 px-4 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Approve &amp; Run Research</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live step progress */}
      {(isRunning || (stepLogs.length > 0 && !result)) && (
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141821] space-y-4">
          <div className="flex items-center gap-2.5 text-sm font-medium text-slate-900 dark:text-slate-100">
            <Loader2 className="w-4 h-4 animate-spin text-[#1E3A8A] dark:text-blue-400 shrink-0" />
            <span>{statusMessage || 'Gathering live web evidence...'}</span>
          </div>

          {stepLogs.length > 0 && (
            <div className="space-y-2.5">
              {stepLogs.map((log) => (
                <div
                  key={log.step}
                  className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300"
                >
                  {log.status === 'done' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 dark:text-slate-200">
                      Step {log.step}/{log.total}: {log.query}
                    </div>
                    {log.status === 'done' && (
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                        {log.sourceCount} web source{log.sourceCount === 1 ? '' : 's'} cited
                        {log.summary ? ` · ${log.summary}` : ''}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Final cited research report */}
      {result && (
        <article className="p-5 sm:p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141821] space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="min-w-0">
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {result.language} ·{' '}
                {result.sources.length > 0
                  ? `${result.sources.length} verified web sources`
                  : 'Structured synthesis (no live web citations on this key tier)'}
              </div>
              <h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">
                {result.topic}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  onSpeak(result.topic, result.report.slice(0, 4200), 'en-US')
                }
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>Listen</span>
              </button>
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export .md</span>
              </button>
              <button
                type="button"
                disabled={savedReport}
                onClick={() => {
                  onSaveReportAsDocument(result.topic, result.report, result.language);
                  setSavedReport(true);
                }}
                className="h-8 px-3 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] disabled:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>{savedReport ? 'Saved to Library' : 'Save to Library'}</span>
              </button>
            </div>
          </div>

          <MarkdownText text={result.report} sources={result.sources} />

          {result.sources.length > 0 && (
            <div className="pt-5 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Cited Sources ({result.sources.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {result.sources.map((src, idx) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0C0F14] hover:border-blue-400 dark:hover:border-blue-600 text-xs text-slate-700 dark:text-slate-300 transition-colors min-w-0"
                  >
                    <span className="truncate">
                      <span className="font-mono text-[11px] text-slate-400 mr-1.5">
                        [{idx + 1}]
                      </span>
                      {src.title}
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </article>
      )}
    </div>
  );
}
