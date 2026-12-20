import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { extractDocumentPayload, type ExtractedPayload } from './server/extract';
import { fetchWebsiteContent } from './server/fetchUrl';
import { ai, assertApiKeyConfigured, audioAi, formatGeminiError, withTransientRetry } from './server/gemini';
import { attachLiveWebSockets } from './server/liveWs';
import { isRtlLanguageCode, normalizeBcp47ForSpeech, sanitizeFileName } from './src/utils/fileTypes';
import { dedupeCitations } from './src/utils/pcmAudio';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Trust reverse proxy headers in hosted environments
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Basic security headers (never set X-Frame-Options because AI Studio uses an iframe preview)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json({ limit: '4mb' }));

// Memory storage upload middleware: accepts ANY file type up to 25MB
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024,
    files: 1,
  },
});

const ANALYSIS_SCHEMA = {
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

function parseJsonSafe(raw: string | undefined): Record<string, unknown> {
  if (!raw || !raw.trim()) {
    throw new Error('The AI model returned an empty response. Please try again.');
  }
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Strip markdown code fence if ever emitted
    const stripped = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    return JSON.parse(stripped);
  }
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'LinguaRead API',
    status: 'healthy',
    timestamp: new Date().toISOString(),
  });
});

type AnalysisInputBlock =
  | { type: 'text'; text: string }
  | { type: 'document'; mime_type: string; data: string }
  | { type: 'image'; mime_type: string; data: string }
  | { type: 'video'; mime_type: string; data: string };

function getDepthInstruction(depth: string): string {
  if (depth === 'concise') {
    return 'Keep the summary crisp (2-3 sentences) and list 3 key takeaways.';
  }
  if (depth === 'detailed') {
    return 'Provide a thorough multi-sentence summary, 5-6 detailed takeaways, and up to 8 key entities/glossary terms.';
  }
  return 'Provide a clear 1-paragraph summary, 4 key takeaways, and 3-5 notable entities.';
}

const VALID_FOCUS_MODES = new Set(['comprehensive', 'executive', 'study', 'data', 'seo']);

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

async function runGeminiAnalysis(params: {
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

app.post('/api/analyze', upload.single('file'), async (req: Request, res: Response) => {
  try {
    assertApiKeyConfigured();

    const summaryLanguage = String(req.body?.summaryLanguage || 'English').slice(0, 60);
    const depth = String(req.body?.depth || 'standard');
    const file = req.file;
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const customTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : '';

    if (!file && !rawText) {
      res.status(400).json({ error: 'Please upload a file or paste text to analyze.' });
      return;
    }

    let fileName = sanitizeFileName(customTitle || 'pasted-document.txt');
    let fileSize = Buffer.byteLength(rawText, 'utf8');
    let mimeType = 'text/plain';
    let extracted: ExtractedPayload;

    if (file) {
      fileName = sanitizeFileName(file.originalname || 'uploaded-file');
      fileSize = file.size;
      mimeType = file.mimetype || 'application/octet-stream';
      extracted = await extractDocumentPayload(file.buffer, fileName, mimeType);
    } else {
      extracted = { kind: 'text', text: rawText, warnings: [] };
    }

    const result = await runGeminiAnalysis({
      extracted,
      fileName,
      fileSize,
      mimeType,
      summaryLanguage,
      depth,
      focusMode: String(req.body?.focusMode || 'comprehensive'),
      titleHint: file ? undefined : customTitle || 'Pasted Text',
    });

    if (!result.ok) {
      res.status(result.errorStatus).json({ error: result.error });
      return;
    }

    res.json(result.data);
  } catch (error) {
    const { status, message } = formatGeminiError(error);
    res.status(status).json({ error: message });
  }
});

app.post('/api/scrape', async (req: Request, res: Response) => {
  try {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Please enter a website URL to scrape.' });
      return;
    }
    if (rawUrl.length > 2048) {
      res.status(400).json({ error: 'The URL is too long. Please enter a shorter link.' });
      return;
    }

    const includeLinksAndTables = req.body?.includeLinksAndTables !== false;
    const includeMetadataAndHeadings = req.body?.includeMetadataAndHeadings !== false;

    const fetched = await fetchWebsiteContent(rawUrl, {
      includeLinksAndTables,
      includeMetadataAndHeadings,
    });

    const text = fetched.payload.kind === 'text' ? fetched.payload.text : '';
    res.json({
      finalUrl: fetched.finalUrl,
      fileName: fetched.fileName,
      fileSize: fetched.fileSize,
      mimeType: fetched.mimeType,
      title: fetched.titleHint,
      text: text.slice(0, 60_000),
      webScrape: fetched.webScrape || null,
      isBinaryDocument: fetched.payload.kind === 'multimodal',
    });
  } catch (err) {
    const msg = (err as Error)?.message || 'Could not scrape content from that website link.';
    const status = msg.includes('5 MB') ? 413 : 400;
    res.status(status).json({ error: msg });
  }
});

app.post('/api/analyze-url', async (req: Request, res: Response) => {
  try {
    assertApiKeyConfigured();

    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Please enter a website URL to analyze.' });
      return;
    }
    if (rawUrl.length > 2048) {
      res.status(400).json({ error: 'The URL is too long. Please enter a shorter link.' });
      return;
    }

    const summaryLanguage = String(req.body?.summaryLanguage || 'English').slice(0, 60);
    const depth = String(req.body?.depth || 'standard');
    const focusMode = String(req.body?.focusMode || 'comprehensive');
    const includeLinksAndTables = req.body?.includeLinksAndTables !== false;
    const includeMetadataAndHeadings = req.body?.includeMetadataAndHeadings !== false;

    let fetched;
    try {
      fetched = await fetchWebsiteContent(rawUrl, {
        includeLinksAndTables,
        includeMetadataAndHeadings,
      });
    } catch (fetchErr) {
      const msg = (fetchErr as Error)?.message || 'Could not fetch content from that website link.';
      const status = msg.includes('5 MB') ? 413 : 400;
      res.status(status).json({ error: msg });
      return;
    }

    const result = await runGeminiAnalysis({
      extracted: fetched.payload,
      fileName: fetched.fileName,
      fileSize: fetched.fileSize,
      mimeType: fetched.mimeType,
      summaryLanguage,
      depth,
      focusMode,
      sourceLabel: `Website scrape (${fetched.finalUrl})`,
      sourceUrl: fetched.finalUrl,
      webScrape: fetched.webScrape as unknown as Record<string, unknown> | undefined,
      titleHint: fetched.titleHint,
    });

    if (!result.ok) {
      res.status(result.errorStatus).json({ error: result.error });
      return;
    }

    res.json(result.data);
  } catch (error) {
    const { status, message } = formatGeminiError(error);
    res.status(status).json({ error: message });
  }
});

const TRANSLATION_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: 'Translated executive summary.' },
    translatedText: { type: 'string', description: 'Full faithful translation preserving paragraph breaks.' },
    direction: { type: 'string', enum: ['ltr', 'rtl'] },
  },
  required: ['summary', 'translatedText', 'direction'],
};

app.post('/api/translate', async (req: Request, res: Response) => {
  try {
    assertApiKeyConfigured();
    const { text, summary, targetLanguage, targetCode } = req.body ?? {};
    if (typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Document text is required for translation.' });
      return;
    }
    const langLabel = String(targetLanguage || 'English').slice(0, 60);
    const code = String(targetCode || 'en').slice(0, 12);

    const interaction = await withTransientRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Translate the following summary and document text faithfully into ${langLabel} (${code}). Preserve tone, paragraph breaks, numbers, and proper nouns.\n\nSummary:\n${String(summary || '').slice(0, 4000)}\n\nFull Text:\n${text.slice(0, 50_000)}`,
        system_instruction: `You are a professional literary and technical translator. Produce natural, fluent ${langLabel} output.`,
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: TRANSLATION_SCHEMA,
        },
        store: false,
      })
    );

    const parsed = parseJsonSafe(interaction.output_text);
    res.json({
      targetLanguage: langLabel,
      targetCode: code,
      direction: parsed.direction === 'rtl' || isRtlLanguageCode(code) ? 'rtl' : 'ltr',
      summary: String(parsed.summary || ''),
      translatedText: String(parsed.translatedText || ''),
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    const { status, message } = formatGeminiError(error);
    res.status(status).json({ error: message });
  }
});

app.post('/api/ask', async (req: Request, res: Response) => {
  try {
    assertApiKeyConfigured();
    const { documentText, documentTitle, question, history, answerLanguage } = req.body ?? {};
    if (typeof documentText !== 'string' || !documentText.trim()) {
      res.status(400).json({ error: 'No document context available.' });
      return;
    }
    if (typeof question !== 'string' || !question.trim()) {
      res.status(400).json({ error: 'Please enter a question.' });
      return;
    }

    const replyLang = String(answerLanguage || 'the same language as the question').slice(0, 60);
    const recentHistory = Array.isArray(history)
      ? history
          .slice(-6)
          .map((m: { role?: string; content?: string }) =>
            `${m?.role === 'user' ? 'User' : 'Assistant'}: ${String(m?.content || '').slice(0, 1200)}`
          )
          .join('\n')
      : '';

    const prompt = `Document Title: ${String(documentTitle || 'Document').slice(0, 200)}\n\nDocument Excerpt:\n${documentText.slice(0, 60_000)}\n\n${recentHistory ? `Recent Conversation:\n${recentHistory}\n\n` : ''}Question: ${question.trim().slice(0, 1500)}`;

    const interaction = await withTransientRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: `Answer strictly based on the provided document content. Respond clearly and concisely in ${replyLang}. If the document does not contain the answer, say so plainly without guessing.`,
        generation_config: { thinking_level: 'low' },
        store: false,
      })
    );

    res.json({
      answer: (interaction.output_text || '').trim(),
    });
  } catch (error) {
    const { status, message } = formatGeminiError(error);
    res.status(status).json({ error: message });
  }
});

const ALLOWED_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
const STYLE_MAP: Record<string, string> = {
  natural: 'Clear, warm, natural everyday reading voice',
  narrator: 'Calm, engaging audiobook narrator with gentle pacing',
  articulate: 'Measured, articulate pronunciation suitable for language learners',
  anchor: 'Crisp, confident professional newsreader tone',
};

app.post('/api/tts', async (req: Request, res: Response) => {
  try {
    assertApiKeyConfigured();
    const { text, voice, style, languageCode } = req.body ?? {};
    if (typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }

    const safeText = text.trim().slice(0, 4500);
    const safeVoice = ALLOWED_VOICES.has(String(voice)) ? String(voice) : 'Kore';
    const safeStyle = STYLE_MAP[String(style)] || STYLE_MAP.natural;
    const bcp47 = normalizeBcp47ForSpeech(String(languageCode || 'en-US'));

    const interaction = await withTransientRetry(() =>
      audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: safeText,
            annotations: [
              {
                type: 'speech_metadata',
                style: safeStyle,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: bcp47,
              voice: safeVoice,
            },
          ],
        },
        store: false,
      })
    );

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'Speech service did not return audio data. Try the Browser Voice option.' });
      return;
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    });
  } catch (error) {
    const { status, message } = formatGeminiError(error);
    res.status(status).json({ error: message });
  }
});

// Helper to extract url_citation annotations safely from Interactions API steps
function extractUrlCitations(steps: unknown): Array<{ url: string; title: string }> {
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

const CHAT_ROLE_PROMPTS: Record<string, string> = {
  analyst:
    'You are LinguaRead, a precision multilingual document analyst. Give clear, structured, well-reasoned answers and cite facts faithfully.',
  researcher:
    'You are a careful research assistant. Synthesize information objectively, highlight trade-offs, and clearly distinguish verified facts from open questions.',
  tutor:
    'You are a patient multilingual language tutor. Explain grammar, vocabulary, idioms, and nuances clearly with practical examples.',
  strategist:
    'You are an executive strategist. Front-load key recommendations, concrete risks, metrics, and actionable next steps with zero fluff.',
  reviewer:
    'You are a rigorous technical reviewer. Identify assumptions, logical gaps, edge cases, and concrete improvements concisely.',
};

const ALLOWED_CHAT_MODELS = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);
const ALLOWED_THINKING_LEVELS = new Set(['minimal', 'low', 'medium', 'high']);

app.post('/api/chat', async (req: Request, res: Response) => {
  try {
    assertApiKeyConfigured();
    const {
      messages,
      model = 'gemini-helium',
      thinkingLevel = 'low',
      role = 'analyst',
      useSearch = false,
      documentContext,
    } = req.body ?? {};

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Please enter a message to start the conversation.' });
      return;
    }

    const safeModel = ALLOWED_CHAT_MODELS.has(String(model)) ? String(model) : 'gemini-helium';
    const enableSearch = Boolean(useSearch);
    // Google Search grounding always uses gemini-helium
    const effectiveModel = enableSearch ? 'gemini-helium' : safeModel;
    const requestedThinking = String(thinkingLevel);
    const effectiveThinking =
      effectiveModel === 'gemini-3.5-flash-lite'
        ? 'minimal'
        : ALLOWED_THINKING_LEVELS.has(requestedThinking)
        ? (requestedThinking as 'minimal' | 'low' | 'medium' | 'high')
        : 'low';

    const baseRole = CHAT_ROLE_PROMPTS[String(role)] || CHAT_ROLE_PROMPTS.analyst;
    const docTitle =
      documentContext && typeof documentContext.title === 'string'
        ? documentContext.title.slice(0, 200)
        : '';
    const docExcerpt =
      documentContext && typeof documentContext.text === 'string'
        ? documentContext.text.trim().slice(0, 35_000)
        : '';

    const systemInstruction = [
      baseRole,
      enableSearch
        ? 'Use Google Search to ground up-to-date claims, facts, statistics, and current events. Be transparent when information is uncertain.'
        : '',
      docExcerpt
        ? `The user has attached an active document for reference.\nDocument Title: ${docTitle || 'Untitled'}\nDocument Content:\n${docExcerpt}`
        : '',
      'Format answers cleanly using concise paragraphs, headings, or bullet lists where helpful.',
    ]
      .filter(Boolean)
      .join('\n\n');

    // Stateless multi-turn replay (store: false)
    const turns = messages
      .slice(-20)
      .filter(
        (m: unknown): m is { role: 'user' | 'assistant'; content: string } =>
          Boolean(m) &&
          typeof m === 'object' &&
          ((m as { role?: string }).role === 'user' || (m as { role?: string }).role === 'assistant') &&
          typeof (m as { content?: unknown }).content === 'string' &&
          (m as { content: string }).content.trim().length > 0
      )
      .map((m) =>
        m.role === 'user'
          ? {
              type: 'user_input' as const,
              content: [{ type: 'text' as const, text: m.content.trim().slice(0, 6000) }],
            }
          : {
              type: 'model_output' as const,
              content: [{ type: 'text' as const, text: m.content.trim().slice(0, 8000) }],
            }
      );

    if (turns.length === 0) {
      res.status(400).json({ error: 'Message content cannot be empty.' });
      return;
    }

    const interaction = await withTransientRetry(() =>
      ai.interactions.create({
        model: effectiveModel,
        input: turns,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: effectiveThinking,
        },
        ...(enableSearch ? { tools: [{ type: 'google_search' as const }] } : {}),
        store: false,
      })
    );

    const reply = (interaction.output_text || '').trim();
    const sources = enableSearch ? extractUrlCitations(interaction.steps) : [];

    res.json({
      reply: reply || 'No response was generated. Please try rephrasing your prompt.',
      model: effectiveModel,
      sources,
      grounded: enableSearch,
    });
  } catch (error) {
    const { status, message } = formatGeminiError(error);
    if (status === 429 && Boolean(req.body?.useSearch)) {
      res.status(429).json({
        error:
          'Google Search grounding quota is reached on this API key tier. Turn off Search to chat directly, or enable a higher-quota key in Settings > Secrets.',
      });
      return;
    }
    res.status(status).json({ error: message });
  }
});

const RESEARCH_PLAN_SCHEMA = {
  type: 'object',
  properties: {
    angle: { type: 'string', description: 'One concise sentence framing the research objective.' },
    queries: {
      type: 'array',
      items: { type: 'string' },
      description: 'Exactly 4 focused, distinct web search queries that together cover the topic thoroughly.',
    },
  },
  required: ['angle', 'queries'],
};

app.post('/api/research/plan', async (req: Request, res: Response) => {
  try {
    assertApiKeyConfigured();
    const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim().slice(0, 1000) : '';
    const language = String(req.body?.language || 'English').slice(0, 60);

    if (!topic) {
      res.status(400).json({ error: 'Please enter a research topic or question.' });
      return;
    }

    const interaction = await withTransientRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Create a focused 4-step web research plan for the following topic. Write the plan and queries in ${language}.\n\nTopic: ${topic}`,
        system_instruction:
          'You are a senior research planner. Produce 4 concrete, non-overlapping web search queries designed to gather authoritative facts, recent updates, comparisons, and caveats.',
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: RESEARCH_PLAN_SCHEMA,
        },
        store: false,
      })
    );

    const parsed = parseJsonSafe(interaction.output_text);
    const queries = Array.isArray(parsed.queries)
      ? parsed.queries.map((q) => String(q).trim()).filter(Boolean).slice(0, 5)
      : [topic];

    res.json({
      topic,
      angle: String(parsed.angle || `Research overview of ${topic}`).slice(0, 300),
      queries: queries.length > 0 ? queries : [topic],
    });
  } catch (error) {
    const { status, message } = formatGeminiError(error);
    res.status(status).json({ error: message });
  }
});

app.post('/api/research/run', async (req: Request, res: Response) => {
  const sendEvent = (event: string, data: Record<string, unknown>) => {
    if (!res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  try {
    assertApiKeyConfigured();
    const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim().slice(0, 1000) : '';
    const language = String(req.body?.language || 'English').slice(0, 60);
    const inputQueries = Array.isArray(req.body?.queries)
      ? req.body.queries
          .map((q: unknown) => String(q || '').trim().slice(0, 260))
          .filter(Boolean)
          .slice(0, 5)
      : [];

    if (!topic) {
      res.status(400).json({ error: 'Please enter a research topic or question.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    let aborted = false;
    req.on('close', () => {
      aborted = true;
    });

    let queries = inputQueries;
    if (queries.length === 0) {
      sendEvent('status', { phase: 'planning', message: 'Planning search strategy...' });
      const planInteraction = await withTransientRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          input: `Generate 3 focused web search queries covering facts, recent developments, and caveats for: ${topic}`,
          system_instruction: 'Return crisp search queries in JSON.',
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: RESEARCH_PLAN_SCHEMA,
          },
          store: false,
        })
      );
      const parsedPlan = parseJsonSafe(planInteraction.output_text);
      queries = Array.isArray(parsedPlan.queries)
        ? parsedPlan.queries.map((q) => String(q).trim()).filter(Boolean).slice(0, 4)
        : [topic];
    }

    if (aborted) return;

    const allSources: Array<{ url: string; title: string }> = [];
    const findings: Array<{ query: string; notes: string; sourceCount: number }> = [];
    let liveSearchAvailable = true;

    for (let i = 0; i < queries.length; i += 1) {
      if (aborted) return;
      const query = queries[i];
      sendEvent('progress', {
        step: i + 1,
        total: queries.length,
        query,
        message: liveSearchAvailable
          ? `Searching web (${i + 1}/${queries.length}): ${query}`
          : `Analyzing angle (${i + 1}/${queries.length}): ${query}`,
      });

      let stepSources: Array<{ url: string; title: string }> = [];
      let notes = '';

      if (liveSearchAvailable) {
        try {
          const searchInteraction = await ai.interactions.create({
            model: 'gemini-helium',
            input: `Research this specific angle using Google Search and produce concise, fact-rich bullet notes with dates, names, and numbers where available.\n\nOverall Topic: ${topic}\nSearch Focus: ${query}\nOutput Language: ${language}`,
            system_instruction:
              'Gather verified, up-to-date facts using Google Search. Never invent statistics or URLs.',
            generation_config: { thinking_level: 'low' },
            tools: [{ type: 'google_search' }],
            store: false,
          });
          stepSources = extractUrlCitations(searchInteraction.steps);
          notes = (searchInteraction.output_text || '').trim().slice(0, 6000);
        } catch (searchErr) {
          const formattedSearch = formatGeminiError(searchErr);
          if (formattedSearch.status === 429) {
            liveSearchAvailable = false;
            sendEvent('status', {
              phase: 'fallback',
              message:
                'Live Google Search quota reached on this key — switching to Gemini knowledge synthesis without live web citations.',
            });
          } else {
            throw searchErr;
          }
        }
      }

      if (!liveSearchAvailable && !notes) {
        const directInteraction = await withTransientRetry(() =>
          ai.interactions.create({
            model: 'gemini-helium',
            input: `Provide concise, well-reasoned bullet notes covering key concepts, established facts, trade-offs, and open questions for this research angle.\n\nOverall Topic: ${topic}\nAngle: ${query}\nOutput Language: ${language}`,
            system_instruction:
              'Be accurate and objective. Do not invent URLs, fake citations, or unverified recent statistics.',
            generation_config: { thinking_level: 'low' },
            store: false,
          })
        );
        notes = (directInteraction.output_text || '').trim().slice(0, 6000);
      }

      allSources.push(...stepSources);
      findings.push({ query, notes, sourceCount: stepSources.length });

      sendEvent('step_done', {
        step: i + 1,
        total: queries.length,
        query,
        sourceCount: stepSources.length,
        summary:
          notes
            .split('\n')
            .find((l) => l.trim().length > 15)
            ?.replace(/^[-*#]\s*/, '')
            .slice(0, 140) || 'Analysis complete.',
      });
    }

    if (aborted) return;

    const uniqueSources = dedupeCitations(allSources).slice(0, 24);
    sendEvent('status', {
      phase: 'synthesizing',
      message:
        uniqueSources.length > 0
          ? `Synthesizing report from ${uniqueSources.length} verified web sources...`
          : 'Synthesizing structured research report...',
    });

    const sourceIndexText = uniqueSources
      .map((s, idx) => `[${idx + 1}] ${s.title} — ${s.url}`)
      .join('\n');

    const evidenceText = findings
      .map((f, idx) => `### Sub-query ${idx + 1}: ${f.query}\n${f.notes}`)
      .join('\n\n');

    const synthesisInteraction = await withTransientRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Write a comprehensive, clearly structured research report in ${language} answering:\n"${topic}"\n\nNotes Gathered:\n${evidenceText}\n\nAvailable Web Sources:\n${sourceIndexText || '(No live web citations attached — do NOT include [1] citation numbers or invent URLs)'}`,
        system_instruction: `You are LinguaRead Research Studio. Write an authoritative, readable Markdown report with these exact sections:
## Executive Summary
## Key Findings
## Detailed Analysis
## Perspectives, Risks & Caveats
## Takeaways & Next Steps

Reference facts accurately from the gathered notes.${uniqueSources.length > 0 ? ' Cite source numbers like [1], [2] matching the Available Web Sources list.' : ' Do not fabricate URLs or citation numbers.'}`,
        generation_config: { thinking_level: 'low' },
        store: false,
      })
    );

    const report = (synthesisInteraction.output_text || '').trim();
    sendEvent('complete', {
      topic,
      report,
      sources: uniqueSources,
      queries,
      language,
      liveSearchUsed: uniqueSources.length > 0,
      completedAt: new Date().toISOString(),
    });
    res.end();
  } catch (error) {
    const { message } = formatGeminiError(error);
    if (!res.headersSent) {
      const { status } = formatGeminiError(error);
      res.status(status).json({ error: message });
      return;
    }
    sendEvent('error', { error: message });
    res.end();
  }
});

// Return JSON 404 for unknown API endpoints instead of falling through to SPA HTML
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Handle multer and unexpected request errors cleanly without leaking stack traces
app.use((err: unknown, _req: Request, res: Response, _next: (e?: unknown) => void) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'File exceeds the 25 MB upload limit. Please compress or split it.' });
      return;
    }
    res.status(400).json({ error: err.message });
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'Invalid JSON request payload.' });
    return;
  }
  console.error('Unhandled server error:', err);
  if (!res.headersSent) {
    res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
  }
});

async function startServer() {
  if (!isProduction) {
    // Provide a lightweight no-WebSocket /@vite/client shim before Vite middlewares
    // so CSS style injection and module runners work without attempting ws://:24678
    // connections that fail inside hosted iframe previews.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();

export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}

export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}

export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const search = url.includes('?') ? url.slice(url.indexOf('?') + 1).replace(/#.*$/, '') : '';
  const hash = url.includes('#') ? url.slice(url.indexOf('#')) : '';
  return pathname + '?' + queryToInject + (search ? '&' + search : '') + hash;
}

export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}

export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distPath, {
        index: false,
        maxAge: '1h',
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`LinguaRead server listening on http://localhost:${PORT}`);
  });

  const detachLiveWs = attachLiveWebSockets(server);

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}. Closing LinguaRead server...`);
    detachLiveWs();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
