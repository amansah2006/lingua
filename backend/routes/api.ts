import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { ai, assertApiKeyConfigured, audioAi, formatGeminiError, withTransientRetry } from '../config/gemini';
import { extractUrlCitations, parseJsonSafe, runGeminiAnalysis } from '../services/analysisService';
import { extractDocumentPayload, type ExtractedPayload } from '../services/extract';
import { fetchWebsiteContent } from '../services/fetchUrl';
import { isRtlLanguageCode, normalizeBcp47ForSpeech, sanitizeFileName } from '../../src/utils/fileTypes';
import { dedupeCitations } from '../../src/utils/pcmAudio';

export const apiRouter = Router();

// Memory storage upload middleware: accepts ANY file type up to 25 MB
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024,
    files: 1,
  },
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

const ALLOWED_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
const STYLE_MAP: Record<string, string> = {
  natural: 'Clear, warm, natural everyday reading voice',
  narrator: 'Calm, engaging audiobook narrator with gentle pacing',
  articulate: 'Measured, articulate pronunciation suitable for language learners',
  anchor: 'Crisp, confident professional newsreader tone',
};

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

apiRouter.get('/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'LinguaRead API',
    status: 'healthy',
    timestamp: new Date().toISOString(),
  });
});

apiRouter.post('/analyze', upload.single('file'), async (req: Request, res: Response) => {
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

apiRouter.post('/scrape', async (req: Request, res: Response) => {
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

    const fetched = await fetchWebsiteContent(rawUrl, {
      includeLinksAndTables: req.body?.includeLinksAndTables !== false,
      includeMetadataAndHeadings: req.body?.includeMetadataAndHeadings !== false,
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
    res.status(msg.includes('5 MB') ? 413 : 400).json({ error: msg });
  }
});

apiRouter.post('/analyze-url', async (req: Request, res: Response) => {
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

    let fetched;
    try {
      fetched = await fetchWebsiteContent(rawUrl, {
        includeLinksAndTables: req.body?.includeLinksAndTables !== false,
        includeMetadataAndHeadings: req.body?.includeMetadataAndHeadings !== false,
      });
    } catch (fetchErr) {
      const msg = (fetchErr as Error)?.message || 'Could not fetch content from that website link.';
      res.status(msg.includes('5 MB') ? 413 : 400).json({ error: msg });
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

apiRouter.post('/translate', async (req: Request, res: Response) => {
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

apiRouter.post('/ask', async (req: Request, res: Response) => {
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

    res.json({ answer: (interaction.output_text || '').trim() });
  } catch (error) {
    const { status, message } = formatGeminiError(error);
    res.status(status).json({ error: message });
  }
});

apiRouter.post('/tts', async (req: Request, res: Response) => {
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
            annotations: [{ type: 'speech_metadata', style: safeStyle }],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ language: bcp47, voice: safeVoice }],
        },
        store: false,
      })
    );

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'Speech service did not return audio data. Try the Browser Voice option.' });
      return;
    }

    res.json({ audioBase64: audio.data, mimeType: audio.mime_type || 'audio/wav' });
  } catch (error) {
    const { status, message } = formatGeminiError(error);
    res.status(status).json({ error: message });
  }
});

apiRouter.post('/chat', async (req: Request, res: Response) => {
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
        generation_config: { thinking_level: effectiveThinking },
        ...(enableSearch ? { tools: [{ type: 'google_search' as const }] } : {}),
        store: false,
      })
    );

    res.json({
      reply: (interaction.output_text || '').trim() || 'No response was generated. Please try rephrasing your prompt.',
      model: effectiveModel,
      sources: enableSearch ? extractUrlCitations(interaction.steps) : [],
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

apiRouter.post('/research/plan', async (req: Request, res: Response) => {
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

apiRouter.post('/research/run', async (req: Request, res: Response) => {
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

    sendEvent('complete', {
      topic,
      report: (synthesisInteraction.output_text || '').trim(),
      sources: uniqueSources,
      queries,
      language,
      liveSearchUsed: uniqueSources.length > 0,
      completedAt: new Date().toISOString(),
    });
    res.end();
  } catch (error) {
    const { status, message } = formatGeminiError(error);
    if (!res.headersSent) {
      res.status(status).json({ error: message });
      return;
    }
    sendEvent('error', { error: message });
    res.end();
  }
});
