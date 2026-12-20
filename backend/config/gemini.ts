import { GoogleGenAI } from '@google/genai';

const API_USER_AGENT = 'aistudio-build';

// Shared default client for multilingual text & multimodal document analysis.
export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': API_USER_AGENT,
    },
  },
});

// Dedicated v1beta client for audio transcription and Gemini 3.8 TTS.
export const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': API_USER_AGENT,
    },
  },
});

// Dedicated v1beta client for Live API (BidiGenerateContent) sessions.
export const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': API_USER_AGENT,
    },
  },
});

export function assertApiKeyConfigured(): void {
  if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_API_KEY.trim()) {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Please check your key in the Settings > Secrets panel.'
    );
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
}

export function formatGeminiError(error: unknown): { status: number; message: string } {
  const err = error as { status?: number; statusCode?: number; message?: string };
  const status = err?.statusCode ?? err?.status ?? 500;
  const rawMessage = err?.message || 'An unexpected error occurred while processing the request.';

  if (status === 400 && /API_KEY_INVALID/i.test(rawMessage)) {
    return {
      status: 400,
      message: 'The configured API key appears invalid. Please verify it in Settings > Secrets.',
    };
  }
  if (status === 403 || /PERMISSION_DENIED/i.test(rawMessage)) {
    return {
      status: 403,
      message: 'Permission denied by the AI service. Please check your API key in Settings > Secrets.',
    };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED/i.test(rawMessage)) {
    return {
      status: 429,
      message: 'Rate limit or quota reached. Please wait a moment and try again.',
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMessage.slice(0, 320),
  };
}

export async function withTransientRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const err = error as { status?: number; statusCode?: number };
      const code = err?.statusCode ?? err?.status;
      const retryable = code === 502 || code === 503 || code === 504;
      if (!retryable || attempt === maxAttempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
    }
  }
  throw lastError;
}
