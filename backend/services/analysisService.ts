import { ai, audioAi, withTransientRetry } from '../config/gemini';
import { isRtlLanguageCode } from '../../src/utils/fileTypes';
import { dedupeCitations } from '../../src/utils/pcmAudio';
import type { ExtractedPayload } from './extract';

export const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    detectedLanguage: { type: 'string', description: 'Human-readable name of the primary language, e.g., Japanese, Arabic, Spanish, English, Hindi.' },
    languageCode: { type: 'string', description: 'ISO 639-1 two-letter language code, e.g., ja, ar, es, en, hi.' },
    script: { type: 'string', description: 'Writing system/script used, e.g., Latin, Arabic (RTL), Devanagari, Kanji/Kana, Cyrillic.' },
    direction: { type: 'string', enum: ['ltr', 'rtl'], description: 'Text reading direction.' },
    documentType: { type: 'string', description: 'Detected document type, e.g., Policy Brief, Contract, Receipt, Research Paper, Code Module, Audio Transcript.' },
    title: { type: 'string', description: 'Clear concise title inferred from the content (in original language or clean title).' },
    summary: { type: 'string', description: 'Executive summary in the requested output language.' },
    keyTakeaways: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 6 concise key takeaways in the requested output language.',
    },
    tone: { type: 'string', description: 'Observed tone and register, e.g., Formal, academic, conversational, legal.' },
    complexity: { type: 'string', description: 'Reading complexity level, e.g., Accessible, Intermediate, Technical.' },
    topics: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 5 concise subject topics.',
    },
    entities: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          term: { type: 'string' },
          category: { type: 'string' },
          context: { type: 'string' },
        },
        required: ['term', 'category', 'context'],
      },
      description: 'Key named entities, dates, organizations, figures, or glossary terms.',
    },
    extractedText: {
      type: 'string',
      description: 'Full accurate transcription or extracted text from the document in its original language (preserve paragraph breaks).',
    },
    actionItems: {
      type: 'array',
      items: { type: 'string' },
      description: 'Practical next steps, obligations, or action items found in the document (empty array if none).',
    },
    sentiment: {
      type: 'string',
      enum: ['Positive', 'Neutral', 'Negative', 'Mixed'],
      description: 'Overall emotional or evaluative sentiment of the document.',
    },
    sentimentNote: {
      type: 'string',
      description: 'One short sentence explaining the observed sentiment in the requested output language.',
    },
    keyFigures: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          value: { type: 'string' },
          label: { type: 'string' },
        },
        required: ['value', 'label'],
      },
      description: 'Up to 6 concrete statistics, dates, prices, counts, or KPIs explicitly stated in the document.',
    },
    outline: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          heading: { type: 'string' },
          summary: { type: 'string' },
        },
        required: ['heading', 'summary'],
      },
      description: '3 to 6 structured section-by-section summaries in the requested output language.',
    },
    suggestedQuestions: {
      type: 'array',
      items: { type: 'string' },
      description: '3 insightful follow-up questions a reader could ask about this document.',
    },
    credibilityNotes: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 3 grounded notes about missing context, assumptions, bias, or caveats visible in the text (empty if straightforward).',
    },
  },
  required: [
    'detectedLanguage',
    'languageCode',
    'script',
    'direction',
    'documentType',
    'title',
    'summary',
    'keyTakeaways',
    'tone',
    'complexity',
    'topics',
    'entities',
    'extractedText',
    'actionItems',
    'sentiment',
    'sentimentNote',
    'keyFigures',
    'outline',
    'suggestedQuestions',
    'credibilityNotes',
  ],
};

export function parseJsonSafe(raw: string | undefined): Record<string, unknown> {
  if (!raw || !raw.trim()) {
    throw new Error('The AI model returned an empty response. Please try again.');
  }
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const stripped = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    return JSON.parse(stripped);
  }
}

export function extractUrlCitations(steps: unknown): Array<{ url: string; title: string }> {
  const rawSources: Array<{ url: string; title?: string }> = [];
  if (!Array.isArray(steps)) return [];

  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const s = step as {
      type?: string;
      content?: Array<{
        type?: string;
        annotations?: Array<{ type?: string; url?: string; title?: string }>;
      }>;
    };
    if (s.type === 'model_output' && Array.isArray(s.content)) {
      for (const block of s.content) {
        if (block?.type === 'text' && Array.isArray(block.annotations)) {
          for (const ann of block.annotations) {
            if (ann?.type === 'url_citation' && typeof ann.url === 'string' && ann.url) {
              rawSources.push({ url: ann.url, title: ann.title });
            }
          }
        }
      }
    }
  }
  return dedupeCitations(rawSources);
}

type AnalysisInputBlock =
  | { type: 'text'; text: string }
  | { type: 'document'; mime_type: string; data: string }
  | { type: 'image'; mime_type: string; data: string }
  | { type: 'video'; mime_type: string; data: string };

const VALID_FOCUS_MODES = new Set(['comprehensive', 'executive', 'study', 'data', 'seo']);

function getDepthInstruction(depth: string): string {
  if (depth === 'concise') {
    return 'Keep the summary crisp (2-3 sentences) and list 3 key takeaways.';
  }
  if (depth === 'detailed') {
    return 'Provide a thorough multi-sentence summary, 5-6 detailed takeaways, and up to 8 key entities/glossary terms.';
  }
  return 'Provide a clear 1-paragraph summary, 4 key takeaways, and 3-5 notable entities.';
}

function getFocusInstruction(focusMode: string): string {
  switch (focusMode) {
    case 'executive':
      return 'Optimize for decision-makers: front-load strategic impact, keyFigures, risks, and crisp actionItems.';
    case 'study':
      return 'Optimize for learning: write a clear progressive outline, explain key terminology in entities, and craft thought-provoking suggestedQuestions.';
    case 'data':
      return 'Optimize for data extraction: capture every concrete metric, date, percentage, currency, or table summary in keyFigures and keyTakeaways.';
    case 'seo':
      return 'Optimize for web/editorial review: evaluate heading structure, audience clarity, metadata alignment, credibility, and improvement actionItems.';
    default:
      return 'Provide a balanced, thorough analysis covering executive summary, outline, key figures, takeaways, entities, and credibility notes.';
  }
}

export async function runGeminiAnalysis(params: {
  extracted: ExtractedPayload;
  fileName: string;
  fileSize: number;
  mimeType: string;
  summaryLanguage: string;
  depth: string;
  focusMode?: string;
  sourceLabel?: string;
  sourceUrl?: string;
  webScrape?: Record<string, unknown>;
  titleHint?: string;
}) {
  const {
    extracted,
    fileName,
    fileSize,
    mimeType,
    summaryLanguage,
    depth,
    focusMode = 'comprehensive',
    sourceLabel,
    sourceUrl,
    webScrape,
    titleHint,
  } = params;
  const safeFocus = VALID_FOCUS_MODES.has(focusMode) ? focusMode : 'comprehensive';

  const systemInstruction = `You are LinguaRead, a precision multilingual document and web analyst.
Analyze ANY language, script, website, or file type accurately and efficiently.
- Detect the primary language, ISO 639-1 code, script, and text direction (ltr or rtl).
- Write "summary", "keyTakeaways", "tone", "complexity", "topics", "actionItems", "sentimentNote", "outline", "suggestedQuestions", "credibilityNotes", and entity "category"/"context" in ${summaryLanguage}.
- Preserve "extractedText" faithfully in the document's ORIGINAL language with clean paragraph breaks (do not translate extractedText).
- ${getDepthInstruction(depth)}
- ${getFocusInstruction(safeFocus)}
- Never fabricate facts, statistics, or citations not present in the source.`;

  let preExtractedText = '';
  const inputBlocks: AnalysisInputBlock[] = [];

  if (extracted.kind === 'multimodal') {
    if (extracted.multimodalType === 'audio') {
      const transcriptInteraction = await withTransientRetry(() =>
        audioAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          input: [
            {
              type: 'audio',
              data: extracted.dataBase64,
              mime_type: extracted.mimeType,
            },
            {
              type: 'text',
              text: 'Transcribe this audio accurately in its original spoken language. Preserve punctuation and paragraph breaks.',
            },
          ],
          store: false,
        })
      );
      const transcript = (transcriptInteraction.output_text || '').trim();
      if (!transcript) {
        return {
          ok: false as const,
          errorStatus: 422 as const,
          error: 'No speech could be transcribed from this audio file.',
        };
      }
      preExtractedText = transcript;
      inputBlocks.push({
        type: 'text',
        text: `File name: ${fileName}\nSource: ${sourceLabel || 'Audio transcript'}\n\n${transcript.slice(0, 90_000)}`,
      });
    } else if (extracted.multimodalType === 'document') {
      inputBlocks.push({
        type: 'document',
        mime_type: extracted.mimeType,
        data: extracted.dataBase64,
      });
      inputBlocks.push({
        type: 'text',
        text: `Analyze this document (${fileName}).${sourceLabel ? ` Source: ${sourceLabel}.` : ''} Extract its full text accurately in the original language and return the structured JSON analysis.`,
      });
    } else if (extracted.multimodalType === 'image') {
      inputBlocks.push({
        type: 'image',
        mime_type: extracted.mimeType,
        data: extracted.dataBase64,
      });
      inputBlocks.push({
        type: 'text',
        text: `Analyze this image (${fileName}). Perform OCR in whatever language(s) appear in the image, describe structured content if visual, and return the JSON analysis.`,
      });
    } else {
      inputBlocks.push({
        type: 'video',
        mime_type: extracted.mimeType,
        data: extracted.dataBase64,
      });
      inputBlocks.push({
        type: 'text',
        text: `Analyze this video (${fileName}). Transcribe visible text or speech and return the structured JSON analysis.`,
      });
    }
  } else {
    preExtractedText = extracted.text.slice(0, 90_000);
    if (!preExtractedText.trim()) {
      return {
        ok: false as const,
        errorStatus: 422 as const,
        error: `Could not extract readable text from "${fileName}". Try converting it to PDF, TXT, DOCX, or an image scan.`,
      };
    }
    const headerLines = [
      titleHint ? `Title hint: ${titleHint}` : `File name: ${fileName}`,
      sourceLabel ? `Source: ${sourceLabel}` : `MIME type: ${mimeType}`,
    ].join('\n');
    inputBlocks.push({
      type: 'text',
      text: `${headerLines}\n\nDocument content:\n${preExtractedText}`,
    });
  }

  const interaction = await withTransientRetry(() =>
    ai.interactions.create({
      model: 'gemini-helium',
      input: inputBlocks,
      system_instruction: systemInstruction,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ANALYSIS_SCHEMA,
      },
      store: false,
    })
  );

  const parsed = parseJsonSafe(interaction.output_text);
  const languageCode = String(parsed.languageCode || 'en').slice(0, 12);
  const direction =
    parsed.direction === 'rtl' || isRtlLanguageCode(languageCode) ? 'rtl' : 'ltr';

  const modelExtracted = typeof parsed.extractedText === 'string' ? parsed.extractedText.trim() : '';
  const finalExtracted =
    preExtractedText && preExtractedText.length > modelExtracted.length * 1.15
      ? preExtractedText
      : modelExtracted || preExtractedText;

  return {
    ok: true as const,
    data: {
      fileName,
      fileSize,
      mimeType,
      analysis: {
        detectedLanguage: String(parsed.detectedLanguage || 'Unknown'),
        languageCode,
        script: String(parsed.script || 'Latin'),
        direction,
        documentType: String(parsed.documentType || 'Document'),
        title: String(parsed.title || titleHint || fileName),
        summary: String(parsed.summary || ''),
        keyTakeaways: Array.isArray(parsed.keyTakeaways) ? parsed.keyTakeaways.map(String) : [],
        tone: String(parsed.tone || 'Neutral'),
        complexity: String(parsed.complexity || 'Intermediate'),
        topics: Array.isArray(parsed.topics) ? parsed.topics.map(String) : [],
        entities: Array.isArray(parsed.entities)
          ? parsed.entities
              .filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object')
              .map((e) => ({
                term: String(e.term || ''),
                category: String(e.category || 'Term'),
                context: String(e.context || ''),
              }))
          : [],
        extractedText: finalExtracted,
        actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems.map(String) : [],
        sentiment: ['Positive', 'Neutral', 'Negative', 'Mixed'].includes(String(parsed.sentiment))
          ? (String(parsed.sentiment) as 'Positive' | 'Neutral' | 'Negative' | 'Mixed')
          : 'Neutral',
        sentimentNote: String(parsed.sentimentNote || '').slice(0, 400),
        keyFigures: Array.isArray(parsed.keyFigures)
          ? parsed.keyFigures
              .filter((f): f is Record<string, unknown> => Boolean(f) && typeof f === 'object')
              .slice(0, 8)
              .map((f) => ({
                value: String(f.value || '').slice(0, 60),
                label: String(f.label || '').slice(0, 120),
              }))
          : [],
        outline: Array.isArray(parsed.outline)
          ? parsed.outline
              .filter((o): o is Record<string, unknown> => Boolean(o) && typeof o === 'object')
              .slice(0, 8)
              .map((o) => ({
                heading: String(o.heading || '').slice(0, 160),
                summary: String(o.summary || '').slice(0, 600),
              }))
          : [],
        suggestedQuestions: Array.isArray(parsed.suggestedQuestions)
          ? parsed.suggestedQuestions.map(String).slice(0, 4)
          : [],
        credibilityNotes: Array.isArray(parsed.credibilityNotes)
          ? parsed.credibilityNotes.map(String).slice(0, 5)
          : [],
        focusMode: safeFocus,
        ...(sourceUrl ? { sourceUrl } : {}),
        ...(webScrape ? { webScrape } : {}),
        warnings: extracted.warnings,
      },
    },
  };
}
