import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  Send,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { SavedDocument } from '../types/document';
import { MarkdownText } from './MarkdownText';

interface ChatSource {
  url: string;
  title: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string;
  sources?: ChatSource[];
  grounded?: boolean;
  createdAt: string;
}

interface AiChatViewProps {
  activeDoc: SavedDocument | null;
  onSpeak: (title: string, text: string, languageCode: string) => void;
  onEarnReplyCredit: (title: string) => void;
}

const ROLE_OPTIONS = [
  { id: 'analyst', label: 'Document Analyst' },
  { id: 'researcher', label: 'Research Assistant' },
  { id: 'tutor', label: 'Language Tutor' },
  { id: 'strategist', label: 'Executive Strategist' },
  { id: 'reviewer', label: 'Technical Reviewer' },
];

const SUGGESTED_PROMPTS = [
  'Create a concise study outline for understanding multilingual contract clauses.',
  'Compare formal and casual ways to write an executive summary in Japanese.',
  'What are the key questions I should ask before signing a vendor contract?',
];

export function AiChatView({ activeDoc, onSpeak, onEarnReplyCredit }: AiChatViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [model, setModel] = useState<'gemini-helium' | 'gemini-3.5-flash-lite'>('gemini-helium');
  const [thinkingLevel, setThinkingLevel] = useState<'low' | 'medium' | 'high'>('low');
  const [role, setRole] = useState('analyst');
  const [useSearch, setUseSearch] = useState(false);
  const [attachDoc, setAttachDoc] = useState(Boolean(activeDoc));
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isSending]);

  useEffect(() => {
    if (!activeDoc) setAttachDoc(false);
  }, [activeDoc]);

  const sendMessage = async (promptText?: string) => {
    const trimmed = (promptText ?? input).trim();
    if (!trimmed || isSending) return;

    setError(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setIsSending(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
          model: useSearch ? 'gemini-helium' : model,
          thinkingLevel,
          role,
          useSearch,
          documentContext:
            attachDoc && activeDoc
              ? {
                  title: activeDoc.analysis.title,
                  text: activeDoc.analysis.extractedText,
                }
              : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not generate a reply.');
      }

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: String(data.reply || ''),
        model: String(data.model || model),
        sources: Array.isArray(data.sources) ? data.sources : [],
        grounded: Boolean(data.grounded),
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
      onEarnReplyCredit(trimmed.slice(0, 60));
    } catch (err) {
      setError((err as Error)?.message || 'Failed to reach AI chat service.');
    } finally {
      setIsSending(false);
    }
  };

  const handleCopy = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === msg.id ? null : prev)), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col min-h-[calc(100vh-3.5rem)]">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            AI Chat
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Multi-turn assistant with live Google Search citations and optional document context.
          </p>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setMessages([]);
              setError(null);
            }}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors self-start sm:self-auto"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear chat</span>
          </button>
        )}
      </div>

      {/* Model, Role & Grounding Toolbar */}
      <div className="py-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 border-b border-slate-200 dark:border-slate-800">
        <label className="block">
          <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Model
          </span>
          <select
            aria-label="Chat model"
            value={useSearch ? 'gemini-helium' : model}
            disabled={useSearch}
            onChange={(e) => setModel(e.target.value as 'gemini-helium' | 'gemini-3.5-flash-lite')}
            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141821] text-xs font-medium text-slate-800 dark:text-slate-200 disabled:opacity-70 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
          >
            <option value="gemini-helium">Gemini Helium (General)</option>
            <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash-Lite (Fast)</option>
          </select>
        </label>

        <label className="block">
          <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Reasoning Depth
          </span>
          <select
            aria-label="Reasoning depth"
            value={thinkingLevel}
            disabled={!useSearch && model === 'gemini-3.5-flash-lite'}
            onChange={(e) => setThinkingLevel(e.target.value as 'low' | 'medium' | 'high')}
            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141821] text-xs font-medium text-slate-800 dark:text-slate-200 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
          >
            <option value="low">Fast</option>
            <option value="medium">Balanced</option>
            <option value="high">Deep</option>
          </select>
        </label>

        <label className="block">
          <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Assistant Role
          </span>
          <select
            aria-label="Assistant role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141821] text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={() => setUseSearch((v) => !v)}
            aria-pressed={useSearch}
            className={`flex-1 h-9 px-2.5 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              useSearch
                ? 'border-[#1E3A8A] bg-blue-50 text-[#1E3A8A] dark:bg-blue-950/40 dark:border-blue-500 dark:text-blue-200'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141821] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span>Search</span>
          </button>

          {activeDoc && (
            <button
              type="button"
              onClick={() => setAttachDoc((v) => !v)}
              aria-pressed={attachDoc}
              title={`Attach "${activeDoc.analysis.title}"`}
              className={`flex-1 h-9 px-2.5 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                attachDoc
                  ? 'border-[#1E3A8A] bg-blue-50 text-[#1E3A8A] dark:bg-blue-950/40 dark:border-blue-500 dark:text-blue-200'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141821] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>Doc</span>
            </button>
          )}
        </div>
      </div>

      {attachDoc && activeDoc && (
        <div className="mt-2.5 px-3 py-2 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 text-xs text-blue-900 dark:text-blue-200 flex items-center justify-between gap-2">
          <span className="truncate">
            Active document context: <strong className="font-medium">{activeDoc.analysis.title}</strong>
          </span>
          <button
            type="button"
            onClick={() => setAttachDoc(false)}
            className="text-blue-700 dark:text-blue-300 hover:underline shrink-0"
          >
            Detach
          </button>
        </div>
      )}

      {/* Scrollable conversation thread */}
      <div className="flex-1 py-6 space-y-5 overflow-y-auto">
        {messages.length === 0 ? (
          <div className="py-10 space-y-6">
            <div className="text-center max-w-md mx-auto">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Start a conversation
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Toggle Google Search for live verified web citations, or attach any document from your library for grounded Q&amp;A.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="text-left p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141821] hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 text-xs text-slate-700 dark:text-slate-300 leading-relaxed transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[88%] sm:max-w-[82%] rounded-xl px-4 py-3 border ${
                  msg.role === 'user'
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                    : 'bg-white dark:bg-[#141821] border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                }`}
              >
                {msg.role === 'user' ? (
                  <p className="text-sm whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                ) : (
                  <div className="space-y-3">
                    <MarkdownText text={msg.content} sources={msg.sources} />

                    {msg.sources && msg.sources.length > 0 && (
                      <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-2">
                          Sources ({msg.sources.length})
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {msg.sources.slice(0, 6).map((src, idx) => (
                            <a
                              key={src.url}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0C0F14] hover:border-blue-400 dark:hover:border-blue-600 text-xs text-slate-700 dark:text-slate-300 transition-colors min-w-0"
                            >
                              <span className="truncate">
                                <span className="font-mono text-[11px] text-slate-400 mr-1.5">
                                  [{idx + 1}]
                                </span>
                                {src.title}
                              </span>
                              <ExternalLink className="w-3 h-3 shrink-0 text-slate-400" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="pt-2 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono">
                        {msg.model || model}
                        {msg.grounded ? ' · Google Search' : ''}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onSpeak('AI Chat Reply', msg.content.slice(0, 3500), 'en-US')
                          }
                          aria-label="Listen to reply"
                          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg)}
                          aria-label="Copy reply"
                          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                        >
                          {copiedId === msg.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))
        )}

        {isSending && (
          <div className="flex justify-start">
            <div className="px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141821] text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1E3A8A] dark:text-blue-400" />
              <span>{useSearch ? 'Searching the web and drafting answer...' : 'Thinking...'}</span>
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="px-4 py-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}

        <div ref={threadEndRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-end gap-2"
      >
        <label htmlFor="ai-chat-input" className="sr-only">
          Message AI Chat
        </label>
        <textarea
          id="ai-chat-input"
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void sendMessage();
            }
          }}
          placeholder="Ask anything, verify current facts with Google Search, or discuss your attached document..."
          className="flex-1 min-w-0 resize-none px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141821] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
        />
        <button
          type="submit"
          disabled={isSending || !input.trim()}
          aria-label="Send message"
          className="h-11 px-4 rounded-xl bg-[#1E3A8A] hover:bg-[#1E40AF] disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors shrink-0"
        >
          {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
}
