import { useRef, useState } from 'react';
import {
  Upload,
  FileText,
  ArrowRight,
  AlertCircle,
  Loader2,
  Globe,
  ScanSearch,
  Copy,
  Check,
  Download,
  ExternalLink,
} from 'lucide-react';
import type {
  AnalysisDepth,
  AnalysisFocus,
  SavedDocument,
  WebScrapeData,
} from '../types/document';
import { ANALYSIS_FOCUS_OPTIONS, SUPPORTED_TARGET_LANGUAGES } from '../types/document';
import { formatCategoryLabel, formatFileSize, sanitizeFileName } from '../utils/fileTypes';
import { normalizeWebsiteUrl } from '../utils/urlSecurity';
import { LRC_REWARDS, LRC_SYMBOL, formatTableAsCsv } from '../utils/credits';

export interface ScrapePreviewResult {
  finalUrl: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  title: string;
  text: string;
  webScrape: WebScrapeData | null;
  isBinaryDocument: boolean;
}

export interface ScrapeOptionsInput {
  includeLinksAndTables: boolean;
  includeMetadataAndHeadings: boolean;
}

interface UploadZoneProps {
  sampleDocs: SavedDocument[];
  isAnalyzing: boolean;
  isScrapingPreview: boolean;
  scrapePreview: ScrapePreviewResult | null;
  error: string | null;
  summaryLanguage: string;
  depth: AnalysisDepth;
  focusMode: AnalysisFocus;
  onSummaryLanguageChange: (lang: string) => void;
  onDepthChange: (depth: AnalysisDepth) => void;
  onFocusModeChange: (focus: AnalysisFocus) => void;
  onUploadFile: (file: File) => void;
  onAnalyzeUrl: (url: string, options: ScrapeOptionsInput) => void;
  onQuickScrape: (url: string, options: ScrapeOptionsInput) => void;
  onClearScrapePreview: () => void;
  onAnalyzeText: (title: string, text: string) => void;
  onSelectSample: (id: string) => void;
  onDismissError: () => void;
}

const FORMAT_GROUPS = [
  { group: 'Documents', formats: 'PDF, DOCX, DOC, ODT, RTF, EPUB, TXT, MD' },
  { group: 'Spreadsheets & Slides', formats: 'XLSX, XLS, CSV, TSV, ODS, PPTX, ODP' },
  { group: 'Images & Scans', formats: 'PNG, JPG, WEBP, GIF, TIFF, SVG' },
  { group: 'Audio & Video', formats: 'MP3, WAV, M4A, OGG, FLAC, MP4, WEBM' },
  { group: 'Code & Structured Data', formats: 'JSON, YAML, XML, HTML, SRT, VTT, Source Files' },
];

export function UploadZone({
  sampleDocs,
  isAnalyzing,
  isScrapingPreview,
  scrapePreview,
  error,
  summaryLanguage,
  depth,
  focusMode,
  onSummaryLanguageChange,
  onDepthChange,
  onFocusModeChange,
  onUploadFile,
  onAnalyzeUrl,
  onQuickScrape,
  onClearScrapePreview,
  onAnalyzeText,
  onSelectSample,
  onDismissError,
}: UploadZoneProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [inputMode, setInputMode] = useState<'file' | 'url' | 'paste'>('file');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [includeLinksAndTables, setIncludeLinksAndTables] = useState(true);
  const [includeMetadataAndHeadings, setIncludeMetadataAndHeadings] = useState(true);
  const [pastedTitle, setPastedTitle] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [validationMsg, setValidationMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      setValidationMsg(null);
      onUploadFile(file);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setValidationMsg(null);
      onUploadFile(file);
      e.target.value = '';
    }
  };

  const validateAndGetUrl = (): string | null => {
    const checked = normalizeWebsiteUrl(websiteUrl);
    if (!checked.url || checked.error) {
      setValidationMsg(checked.error || 'Please enter a valid website link.');
      return null;
    }
    setValidationMsg(null);
    return checked.url.toString();
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const safeUrl = validateAndGetUrl();
    if (!safeUrl) return;
    onAnalyzeUrl(safeUrl, { includeLinksAndTables, includeMetadataAndHeadings });
  };

  const handlePreviewClick = () => {
    const safeUrl = validateAndGetUrl();
    if (!safeUrl) return;
    onQuickScrape(safeUrl, { includeLinksAndTables, includeMetadataAndHeadings });
  };

  const handlePasteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pastedText.trim()) {
      setValidationMsg('Please paste or type some text before analyzing.');
      return;
    }
    setValidationMsg(null);
    onAnalyzeText(pastedTitle.trim() || 'Pasted Document', pastedText.trim());
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1600);
    } catch {
      // Clipboard may be restricted in headless contexts
    }
  };

  const handleDownloadJson = (preview: ScrapePreviewResult) => {
    const blob = new Blob([JSON.stringify(preview, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFileName(preview.title || 'web-scrape')}.json`;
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
    a.download = `${sanitizeFileName(caption || 'scraped-table')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-8 sm:py-12">
      {/* Editorial headline */}
      <div className="max-w-2xl mb-8">
        <h1 className="text-[clamp(1.75rem,3vw,2.5rem)] font-semibold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.15] [text-wrap:balance]">
          Understand any document, in any language
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-slate-600 dark:text-slate-400">
          Upload files, scrape structured data from any public website, or paste text in any script.
          Generate deep summaries, translate, ask questions, listen aloud, and earn {LRC_SYMBOL}.
        </p>
      </div>

      {/* Inline error feedback */}
      {(error || validationMsg) && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span className="flex-1">{error || validationMsg}</span>
          <button
            type="button"
            onClick={() => {
              setValidationMsg(null);
              onDismissError();
            }}
            className="text-xs font-medium underline underline-offset-2 whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Input mode tabs + analysis preferences */}
      <div className="mb-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Input source"
            className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg max-w-full overflow-x-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={inputMode === 'file'}
              onClick={() => {
                setValidationMsg(null);
                setInputMode('file');
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                inputMode === 'file'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#141821] dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Upload File
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inputMode === 'url'}
              onClick={() => {
                setValidationMsg(null);
                setInputMode('url');
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                inputMode === 'url'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#141821] dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Web Scraper &amp; Link
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inputMode === 'paste'}
              onClick={() => {
                setValidationMsg(null);
                setInputMode('paste');
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                inputMode === 'paste'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#141821] dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Paste Text
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <label htmlFor="analysis-focus" className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                Focus
              </label>
              <select
                id="analysis-focus"
                value={focusMode}
                onChange={(e) => onFocusModeChange(e.target.value as AnalysisFocus)}
                className="h-8 px-2.5 bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              >
                {ANALYSIS_FOCUS_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="summary-lang" className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                Language
              </label>
              <select
                id="summary-lang"
                value={summaryLanguage}
                onChange={(e) => onSummaryLanguageChange(e.target.value)}
                className="h-8 px-2.5 bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              >
                {SUPPORTED_TARGET_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.label}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="analysis-depth" className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                Detail
              </label>
              <select
                id="analysis-depth"
                value={depth}
                onChange={(e) => onDepthChange(e.target.value as AnalysisDepth)}
                className="h-8 px-2.5 bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              >
                <option value="concise">Concise</option>
                <option value="standard">Standard</option>
                <option value="detailed">Detailed</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Main upload, scrape, or paste surface */}
      {isAnalyzing ? (
        <div
          className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 px-6 py-16 text-center"
          aria-live="polite"
        >
          <Loader2 className="w-7 h-7 mx-auto text-blue-700 dark:text-blue-400 animate-spin" />
          <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
            {inputMode === 'url' ? 'Scraping & analyzing website' : 'Analyzing document'}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Extracting structured content, key figures, outline, sentiment, and insights.
          </p>
        </div>
      ) : inputMode === 'file' ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-xl bg-white dark:bg-[#141821] border border-dashed transition-colors px-6 py-14 text-center ${
            isDragging
              ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20'
              : 'border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600'
          }`}
        >
          <input
            ref={fileInputRef}
            id="universal-file-input"
            type="file"
            className="sr-only"
            onChange={handleFileChange}
            aria-label="Choose any file to analyze"
          />
          <div className="w-11 h-11 mx-auto rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200">
            <Upload className="w-5 h-5" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
            Drop any file here to analyze
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            All file types up to 25 MB in 100+ languages · Earn +{LRC_REWARDS.analyze_file.amount} {LRC_SYMBOL} per analysis
          </p>
          <div className="mt-6">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-sm font-medium transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              Choose File
            </button>
          </div>
        </div>
      ) : inputMode === 'url' ? (
        <div className="space-y-4">
          <form
            onSubmit={handleUrlSubmit}
            noValidate
            className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 p-5 sm:p-7"
          >
            <div className="flex items-start gap-3 mb-5">
              <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Web Scraper &amp; Link Analyzer
                </h2>
                <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                  Extract readable prose, metadata, headings, links, and HTML tables — or analyze public PDFs and documents (up to 5 MB).
                </p>
              </div>
            </div>

            <label
              htmlFor="website-url-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Website or document URL
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="website-url-input"
                type="url"
                inputMode="url"
                autoComplete="url"
                value={websiteUrl}
                onChange={(e) => {
                  setWebsiteUrl(e.target.value);
                  if (validationMsg) setValidationMsg(null);
                }}
                placeholder="https://example.com/article or report.pdf"
                className="w-full sm:flex-1 sm:min-w-0 h-11 px-3.5 text-sm bg-slate-50 dark:bg-[#0C0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
              <button
                type="button"
                disabled={isScrapingPreview}
                onClick={handlePreviewClick}
                className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141821] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-slate-800 dark:text-slate-100 text-sm font-medium transition-colors whitespace-nowrap shrink-0"
              >
                {isScrapingPreview ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ScanSearch className="w-4 h-4" />
                )}
                <span>Quick Scrape</span>
              </button>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <span>Scrape &amp; Analyze</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {/* Scraper extraction toggles */}
            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeLinksAndTables}
                  onChange={(e) => setIncludeLinksAndTables(e.target.checked)}
                  className="rounded border-slate-300 text-[#1E3A8A] focus:ring-blue-600/30"
                />
                <span>Extract links &amp; HTML tables</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeMetadataAndHeadings}
                  onChange={(e) => setIncludeMetadataAndHeadings(e.target.checked)}
                  className="rounded border-slate-300 text-[#1E3A8A] focus:ring-blue-600/30"
                />
                <span>Include headings, images &amp; SEO metadata</span>
              </label>
              <span className="ml-auto font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                +{LRC_REWARDS.analyze_url.amount} {LRC_SYMBOL} for full analysis · +{LRC_REWARDS.quick_scrape.amount} {LRC_SYMBOL} preview
              </span>
            </div>
          </form>

          {/* Instant Quick Scrape Preview Drawer */}
          {scrapePreview && (
            <section className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Quick Scrape Preview · {formatFileSize(scrapePreview.fileSize)}
                  </div>
                  <h3 className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {scrapePreview.title}
                  </h3>
                  <div className="mt-0.5 text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                    {scrapePreview.finalUrl}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownloadJson(scrapePreview)}
                    className="h-8 px-3 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy('scrape-text', scrapePreview.text)}
                    className="h-8 px-3 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                  >
                    {copiedKey === 'scrape-text' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'scrape-text' ? 'Copied' : 'Copy Text'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onAnalyzeUrl(scrapePreview.finalUrl, {
                        includeLinksAndTables,
                        includeMetadataAndHeadings,
                      })
                    }
                    className="h-8 px-3.5 rounded-md bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <span>Analyze (+{LRC_REWARDS.analyze_url.amount} {LRC_SYMBOL})</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClearScrapePreview}
                    className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 px-1.5"
                  >
                    Close
                  </button>
                </div>
              </div>

              {scrapePreview.webScrape && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0C0F14] border border-slate-100 dark:border-slate-800">
                    <div className="text-slate-500">Words</div>
                    <div className="mt-1 font-mono text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {scrapePreview.webScrape.wordCount.toLocaleString()}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0C0F14] border border-slate-100 dark:border-slate-800">
                    <div className="text-slate-500">Headings</div>
                    <div className="mt-1 font-mono text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {scrapePreview.webScrape.headings.length}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0C0F14] border border-slate-100 dark:border-slate-800">
                    <div className="text-slate-500">Links</div>
                    <div className="mt-1 font-mono text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {scrapePreview.webScrape.links.length}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0C0F14] border border-slate-100 dark:border-slate-800">
                    <div className="text-slate-500">Tables</div>
                    <div className="mt-1 font-mono text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {scrapePreview.webScrape.tables.length}
                    </div>
                  </div>
                </div>
              )}

              {scrapePreview.text && (
                <div>
                  <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                    Extracted Text Excerpt
                  </h4>
                  <pre className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0C0F14] border border-slate-200 dark:border-slate-800 text-xs font-serif leading-relaxed text-slate-800 dark:text-slate-200 max-h-56 overflow-y-auto whitespace-pre-wrap break-words">
                    {scrapePreview.text.slice(0, 2800)}
                    {scrapePreview.text.length > 2800 ? '\n…' : ''}
                  </pre>
                </div>
              )}

              {scrapePreview.webScrape && scrapePreview.webScrape.tables.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                      First Detected Table
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        const t = scrapePreview.webScrape!.tables[0];
                        handleDownloadCsv(t.caption || 'table-1', t.headers, t.rows);
                      }}
                      className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      Download CSV
                    </button>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-xs text-left border-collapse">
                      {scrapePreview.webScrape.tables[0].headers.length > 0 && (
                        <thead className="bg-slate-50 dark:bg-[#0C0F14] border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            {scrapePreview.webScrape.tables[0].headers.map((h, i) => (
                              <th key={i} className="px-3 py-2 font-medium text-slate-700 dark:text-slate-300">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                      )}
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {scrapePreview.webScrape.tables[0].rows.slice(0, 5).map((r, ri) => (
                          <tr key={ri}>
                            {r.map((cell, ci) => (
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
              )}

              {scrapePreview.webScrape && scrapePreview.webScrape.links.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                    Sample Extracted Links
                  </h4>
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg max-h-40 overflow-y-auto text-xs">
                    {scrapePreview.webScrape.links.slice(0, 10).map((link, idx) => (
                      <li key={idx} className="px-3 py-2 flex items-center justify-between gap-3">
                        <a
                          href={link.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-700 dark:text-blue-400 hover:underline truncate inline-flex items-center gap-1"
                        >
                          <span className="truncate">{link.text}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                        <span className="text-slate-400 shrink-0">
                          {link.isExternal ? 'External' : 'Internal'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
        </div>
      ) : (
        <form
          onSubmit={handlePasteSubmit}
          className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4"
        >
          <div>
            <label
              htmlFor="paste-title"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Title (optional)
            </label>
            <input
              id="paste-title"
              type="text"
              value={pastedTitle}
              onChange={(e) => setPastedTitle(e.target.value)}
              placeholder="e.g., Tokyo Meeting Minutes or Arabic Excerpt"
              className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0C0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            />
          </div>
          <div>
            <label
              htmlFor="paste-body"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Document text (any language or script)
            </label>
            <textarea
              id="paste-body"
              rows={7}
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder="Paste text in English, Japanese, Arabic, Hindi, Spanish, French, Chinese, Cyrillic, or any other language..."
              className="w-full p-3.5 text-sm font-serif leading-relaxed bg-slate-50 dark:bg-[#0C0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30 resize-y"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {pastedText.length.toLocaleString()} characters · Earn +{LRC_REWARDS.analyze_text.amount} {LRC_SYMBOL}
            </span>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-sm font-medium transition-colors whitespace-nowrap"
            >
              <span>Analyze Text</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      )}

      {/* Multilingual sample library for instant testing */}
      <section className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-baseline justify-between mb-3.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Explore sample documents
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Pre-loaded multilingual examples
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {sampleDocs.map((doc) => (
            <button
              key={doc.id}
              type="button"
              onClick={() => onSelectSample(doc.id)}
              className="text-left p-3.5 rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-600 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <div className="flex items-start gap-3">
                <FileText className="w-4 h-4 mt-0.5 text-slate-400 shrink-0" />
                <div className="min-w-0">
                  <div
                    className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate"
                    dir={doc.analysis.direction}
                  >
                    {doc.analysis.title}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
                    <span>{doc.analysis.detectedLanguage}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatCategoryLabel(doc.category)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatFileSize(doc.fileSize)}</span>
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Supported file types ledger */}
      <section className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3.5">
          Supported file formats
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2.5 text-sm">
          {FORMAT_GROUPS.map((item) => (
            <div
              key={item.group}
              className="flex flex-col py-2 border-b border-slate-200/70 dark:border-slate-800/70"
            >
              <span className="font-medium text-slate-800 dark:text-slate-200">{item.group}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                {item.formats}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
