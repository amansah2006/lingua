import type { ReactNode } from 'react';
import { isSafeHttpUrl } from '../utils/pcmAudio';

interface CitationSource {
  url: string;
  title: string;
}

interface MarkdownTextProps {
  text: string;
  sources?: CitationSource[];
  className?: string;
}

function renderInline(line: string, sources?: CitationSource[]): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Match **bold**, `code`, or [n] numeric citation refs
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[\d+\])/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`b-${keyCounter++}`} className="font-semibold text-slate-900 dark:text-slate-100">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`c-${keyCounter++}`}
          className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[0.88em] text-slate-800 dark:text-slate-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (/^\[\d+\]$/.test(token)) {
      const idx = Number(token.slice(1, -1)) - 1;
      const source = sources && idx >= 0 && idx < sources.length ? sources[idx] : null;
      if (source && isSafeHttpUrl(source.url)) {
        nodes.push(
          <a
            key={`ref-${keyCounter++}`}
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            title={source.title}
            className="inline-block ml-0.5 px-1 text-[11px] font-mono text-[#1E3A8A] dark:text-blue-300 hover:underline align-super"
          >
            {token}
          </a>
        );
      } else {
        nodes.push(
          <span key={`ref-t-${keyCounter++}`} className="text-slate-500 dark:text-slate-400 font-mono text-[0.85em]">
            {token}
          </span>
        );
      }
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }
  return nodes;
}

export function MarkdownText({ text, sources, className = '' }: MarkdownTextProps) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let listType: 'ul' | 'ol' | null = null;
  let blockKey = 0;

  const flushList = () => {
    if (listItems.length === 0 || !listType) return;
    if (listType === 'ul') {
      blocks.push(
        <ul key={`ul-${blockKey++}`} className="list-disc pl-5 space-y-1.5 text-slate-700 dark:text-slate-300">
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item, sources)}
            </li>
          ))}
        </ul>
      );
    } else {
      blocks.push(
        <ol key={`ol-${blockKey++}`} className="list-decimal pl-5 space-y-1.5 text-slate-700 dark:text-slate-300">
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item, sources)}
            </li>
          ))}
        </ol>
      );
    }
    listItems = [];
    listType = null;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      continue;
    }

    if (trimmed.startsWith('### ')) {
      flushList();
      blocks.push(
        <h3
          key={`h3-${blockKey++}`}
          className="text-sm font-semibold text-slate-900 dark:text-slate-100 pt-2"
        >
          {renderInline(trimmed.slice(4), sources)}
        </h3>
      );
    } else if (trimmed.startsWith('## ')) {
      flushList();
      blocks.push(
        <h2
          key={`h2-${blockKey++}`}
          className="text-base font-semibold text-slate-900 dark:text-slate-100 pt-3 pb-1 border-b border-slate-200 dark:border-slate-800"
        >
          {renderInline(trimmed.slice(3), sources)}
        </h2>
      );
    } else if (trimmed.startsWith('# ')) {
      flushList();
      blocks.push(
        <h1
          key={`h1-${blockKey++}`}
          className="text-lg font-semibold text-slate-900 dark:text-slate-100 pt-2"
        >
          {renderInline(trimmed.slice(2), sources)}
        </h1>
      );
    } else if (/^[-*]\s+/.test(trimmed)) {
      if (listType !== 'ul') {
        flushList();
        listType = 'ul';
      }
      listItems.push(trimmed.replace(/^[-*]\s+/, ''));
    } else if (/^\d+\.\s+/.test(trimmed)) {
      if (listType !== 'ol') {
        flushList();
        listType = 'ol';
      }
      listItems.push(trimmed.replace(/^\d+\.\s+/, ''));
    } else {
      flushList();
      blocks.push(
        <p key={`p-${blockKey++}`} className="leading-relaxed text-slate-700 dark:text-slate-300">
          {renderInline(trimmed, sources)}
        </p>
      );
    }
  }
  flushList();

  return <div className={`space-y-3 text-sm ${className}`}>{blocks}</div>;
}
