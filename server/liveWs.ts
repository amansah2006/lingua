import type { Server as HttpServer, IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import { Modality, type LiveServerMessage } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import { assertApiKeyConfigured, formatGeminiError, liveAi } from './gemini';

const ALLOWED_PRESET_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
const MAX_AUDIO_FRAME_CHARS = 128_000;

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function parseQuery(req: IncomingMessage): URLSearchParams {
  try {
    const parsed = new URL(req.url || '/', 'http://localhost');
    return parsed.searchParams;
  } catch {
    return new URLSearchParams();
  }
}

function sanitizeLanguageCode(raw: string | null): string {
  const cleaned = (raw || '').trim();
  if (!cleaned) return '';
  // Allow BCP-47 like en, en-US, zh-CN, hi, ar
  if (/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,4})?$/.test(cleaned)) {
    return cleaned;
  }
  return '';
}

async function handleTranscribeSocket(clientWs: WebSocket, req: IncomingMessage): Promise<void> {
  try {
    assertApiKeyConfigured();
  } catch (err) {
    sendJson(clientWs, { type: 'error', error: formatGeminiError(err).message });
    clientWs.close(1011, 'API key missing');
    return;
  }

  const params = parseQuery(req);
  const langCode = sanitizeLanguageCode(params.get('lang'));
  const languageCodes = langCode ? [langCode] : [];

  let isClosed = false;
  let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;

  const cleanup = () => {
    if (isClosed) return;
    isClosed = true;
    try {
      session?.close();
    } catch {
      // Ignore close errors during teardown
    }
    session = null;
  };

  clientWs.on('close', cleanup);
  clientWs.on('error', cleanup);

  try {
    const connected = await liveAi.live.connect({
      model: 'gemini-3.5-transcribe-live',
      config: {
        responseModalities: [Modality.TEXT],
        inputAudioTranscription: {
          languageCodes,
        },
      },
      callbacks: {
        onmessage: (message: LiveServerMessage) => {
          const content = message.serverContent;
          if (content?.interimInputTranscription?.text) {
            sendJson(clientWs, {
              type: 'interim',
              interimTranscript: content.interimInputTranscription.text,
            });
          }
          if (content?.inputTranscription?.text) {
            sendJson(clientWs, {
              type: 'transcript',
              transcript: content.inputTranscription.text,
            });
          }
        },
        onerror: (err: unknown) => {
          console.error('Live transcription upstream error:', err);
          sendJson(clientWs, {
            type: 'error',
            error: 'Live transcription connection interrupted. Please restart.',
          });
        },
        onclose: () => {
          if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
            sendJson(clientWs, { type: 'closed' });
            clientWs.close(1000, 'Upstream closed');
          }
          cleanup();
        },
      },
    });

    if (isClosed) {
      connected.close();
      return;
    }
    session = connected;
    sendJson(clientWs, { type: 'ready', model: 'gemini-3.5-transcribe-live' });
  } catch (err) {
    const formatted = formatGeminiError(err);
    sendJson(clientWs, { type: 'error', error: formatted.message });
    clientWs.close(1011, 'Upstream error');
    cleanup();
    return;
  }

  clientWs.on('message', (rawData) => {
    if (!session || isClosed) return;
    try {
      const msg = JSON.parse(rawData.toString()) as { audio?: unknown; type?: string };
      if (msg.type === 'stop') {
        cleanup();
        clientWs.close(1000, 'Stopped by client');
        return;
      }
      if (typeof msg.audio === 'string' && msg.audio.length > 0 && msg.audio.length <= MAX_AUDIO_FRAME_CHARS) {
        session.sendRealtimeInput({
          audio: {
            data: msg.audio,
            mimeType: 'audio/pcm;rate=16000',
          },
        });
      }
    } catch {
      // Ignore malformed individual audio frames
    }
  });
}

async function handleTranslateSocket(clientWs: WebSocket, req: IncomingMessage): Promise<void> {
  try {
    assertApiKeyConfigured();
  } catch (err) {
    sendJson(clientWs, { type: 'error', error: formatGeminiError(err).message });
    clientWs.close(1011, 'API key missing');
    return;
  }

  const params = parseQuery(req);
  const targetLang = sanitizeLanguageCode(params.get('target')) || 'es';
  const requestedVoice = (params.get('voice') || '').trim();
  const usePresetVoice = ALLOWED_PRESET_VOICES.has(requestedVoice);

  let isClosed = false;
  let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;

  const cleanup = () => {
    if (isClosed) return;
    isClosed = true;
    try {
      session?.close();
    } catch {
      // Ignore close errors during teardown
    }
    session = null;
  };

  clientWs.on('close', cleanup);
  clientWs.on('error', cleanup);

  try {
    // Strictly follow gemini-4-live-translate rules: no tools, no thinkingConfig,
    // audio input only, optional preset voice (omit speechConfig to mirror speaker).
    const connected = await liveAi.live.connect({
      model: 'gemini-4-live-translate',
      config: {
        responseModalities: [Modality.AUDIO],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        translationConfig: {
          targetLanguageCode: targetLang,
          echoTargetLanguage: false,
        },
        ...(usePresetVoice
          ? {
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: requestedVoice },
                },
              },
            }
          : {}),
      },
      callbacks: {
        onmessage: (message: LiveServerMessage) => {
          const content = message.serverContent;
          if (content?.inputTranscription?.text) {
            sendJson(clientWs, {
              type: 'inputTranscript',
              inputTranscript: content.inputTranscription.text,
            });
          }
          if (content?.outputTranscription?.text) {
            sendJson(clientWs, {
              type: 'outputTranscript',
              outputTranscript: content.outputTranscription.text,
            });
          }
          for (const part of content?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              sendJson(clientWs, {
                type: 'audio',
                audio: part.inlineData.data,
              });
            }
          }
          if (content?.interrupted) {
            sendJson(clientWs, { type: 'interrupted' });
          }
        },
        onerror: (err: unknown) => {
          console.error('Live translation upstream error:', err);
          sendJson(clientWs, {
            type: 'error',
            error: 'Live translation connection interrupted. Please restart.',
          });
        },
        onclose: () => {
          if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
            sendJson(clientWs, { type: 'closed' });
            clientWs.close(1000, 'Upstream closed');
          }
          cleanup();
        },
      },
    });

    if (isClosed) {
      connected.close();
      return;
    }
    session = connected;
    sendJson(clientWs, {
      type: 'ready',
      model: 'gemini-4-live-translate',
      targetLanguageCode: targetLang,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    sendJson(clientWs, { type: 'error', error: formatted.message });
    clientWs.close(1011, 'Upstream error');
    cleanup();
    return;
  }

  clientWs.on('message', (rawData) => {
    if (!session || isClosed) return;
    try {
      const msg = JSON.parse(rawData.toString()) as { audio?: unknown; type?: string };
      if (msg.type === 'stop') {
        cleanup();
        clientWs.close(1000, 'Stopped by client');
        return;
      }
      if (typeof msg.audio === 'string' && msg.audio.length > 0 && msg.audio.length <= MAX_AUDIO_FRAME_CHARS) {
        session.sendRealtimeInput({
          audio: {
            data: msg.audio,
            mimeType: 'audio/pcm;rate=16000',
          },
        });
      }
    } catch {
      // Ignore malformed individual audio frames
    }
  });
}

export function attachLiveWebSockets(server: HttpServer): () => void {
  const transcribeWss = new WebSocketServer({ noServer: true, maxPayload: 256_000 });
  const translateWss = new WebSocketServer({ noServer: true, maxPayload: 256_000 });

  transcribeWss.on('connection', (ws, req) => {
    void handleTranscribeSocket(ws, req);
  });

  translateWss.on('connection', (ws, req) => {
    void handleTranslateSocket(ws, req);
  });

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/ws/transcribe') {
      transcribeWss.handleUpgrade(req, socket, head, (ws) => {
        transcribeWss.emit('connection', ws, req);
      });
      return;
    }
    if (urlPath === '/ws/translate') {
      translateWss.handleUpgrade(req, socket, head, (ws) => {
        translateWss.emit('connection', ws, req);
      });
      return;
    }
    socket.destroy();
  };

  server.on('upgrade', onUpgrade);

  return () => {
    server.off('upgrade', onUpgrade);
    for (const client of transcribeWss.clients) client.close(1001, 'Server shutting down');
    for (const client of translateWss.clients) client.close(1001, 'Server shutting down');
    transcribeWss.close();
    translateWss.close();
  };
}
