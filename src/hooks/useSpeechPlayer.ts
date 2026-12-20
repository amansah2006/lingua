import { useCallback, useEffect, useRef, useState } from 'react';
import type { SpeechQueueState, TtsEngine, TtsStyle, TtsVoice } from '../types/document';
import { chunkTextForSpeech, normalizeBcp47ForSpeech } from '../utils/fileTypes';

const INITIAL_STATE: SpeechQueueState = {
  status: 'idle',
  engine: 'studio',
  voice: 'Kore',
  style: 'natural',
  rate: 1,
  title: '',
  text: '',
  languageCode: 'en',
  currentTime: 0,
  duration: 0,
  chunkIndex: 0,
  totalChunks: 0,
  audioUrl: null,
  error: null,
};

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || 'audio/wav' });
  return URL.createObjectURL(blob);
}

export function useSpeechPlayer() {
  const [state, setState] = useState<SpeechQueueState>(INITIAL_STATE);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const chunksRef = useRef<string[]>([]);
  const browserTimerRef = useRef<number | null>(null);
  const activeRunIdRef = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;

  const clearObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  const clearBrowserTimer = useCallback(() => {
    if (browserTimerRef.current !== null) {
      window.clearInterval(browserTimerRef.current);
      browserTimerRef.current = null;
    }
  }, []);

  const stopAllInternal = useCallback(() => {
    activeRunIdRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    clearBrowserTimer();

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech cancel edge cases
      }
    }
  }, [clearBrowserTimer]);

  const stop = useCallback(() => {
    stopAllInternal();
    clearObjectUrl();
    setState((prev) => ({
      ...prev,
      status: 'idle',
      currentTime: 0,
      duration: 0,
      audioUrl: null,
      error: null,
    }));
  }, [stopAllInternal, clearObjectUrl]);

  const dismiss = useCallback(() => {
    stopAllInternal();
    clearObjectUrl();
    chunksRef.current = [];
    setState((prev) => ({
      ...INITIAL_STATE,
      engine: prev.engine,
      voice: prev.voice,
      style: prev.style,
      rate: prev.rate,
    }));
  }, [stopAllInternal, clearObjectUrl]);

  const playBrowserChunk = useCallback(
    (runId: number, chunkIndex: number, rate: number, languageCode: string) => {
      if (runId !== activeRunIdRef.current) return;
      const chunks = chunksRef.current;
      if (chunkIndex >= chunks.length) {
        clearBrowserTimer();
        setState((prev) => ({
          ...prev,
          status: 'idle',
          currentTime: prev.duration,
          chunkIndex: chunks.length - 1,
        }));
        return;
      }

      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setState((prev) => ({
          ...prev,
          status: 'error',
          error: 'Browser speech synthesis is unavailable in this browser. Switch to Studio Voice.',
        }));
        return;
      }

      const chunk = chunks[chunkIndex];
      const utterance = new SpeechSynthesisUtterance(chunk);
      const bcp47 = normalizeBcp47ForSpeech(languageCode);
      utterance.lang = bcp47;
      utterance.rate = rate;

      const voices = window.speechSynthesis.getVoices();
      const baseLang = bcp47.split('-')[0].toLowerCase();
      const matchingVoice =
        voices.find((v) => v.lang.toLowerCase() === bcp47.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(baseLang));
      if (matchingVoice) utterance.voice = matchingVoice;

      const estDuration = Math.max(2, Math.round((chunk.length / 13) / rate));
      clearBrowserTimer();
      let elapsed = 0;
      setState((prev) => ({
        ...prev,
        status: 'playing',
        currentTime: 0,
        duration: estDuration,
        chunkIndex,
        totalChunks: chunks.length,
        error: null,
      }));

      browserTimerRef.current = window.setInterval(() => {
        if (runId !== activeRunIdRef.current) {
          clearBrowserTimer();
          return;
        }
        if (window.speechSynthesis.paused) return;
        elapsed = Math.min(estDuration, elapsed + 0.25);
        setState((prev) => ({ ...prev, currentTime: elapsed }));
      }, 250);

      utterance.onend = () => {
        if (runId !== activeRunIdRef.current) return;
        clearBrowserTimer();
        playBrowserChunk(runId, chunkIndex + 1, rate, languageCode);
      };

      utterance.onerror = (event) => {
        if (runId !== activeRunIdRef.current) return;
        if (event.error === 'interrupted' || event.error === 'canceled') return;
        clearBrowserTimer();
        setState((prev) => ({
          ...prev,
          status: 'error',
          error: 'Browser voice could not read this language. Switch to Studio Voice.',
        }));
      };

      try {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
      } catch {
        clearBrowserTimer();
        setState((prev) => ({
          ...prev,
          status: 'error',
          error: 'Unable to start browser speech playback.',
        }));
      }
    },
    [clearBrowserTimer]
  );

  const playStudioChunk = useCallback(
    async (
      runId: number,
      chunkIndex: number,
      voice: TtsVoice,
      style: TtsStyle,
      rate: number,
      languageCode: string
    ) => {
      if (runId !== activeRunIdRef.current) return;
      const chunks = chunksRef.current;
      if (chunkIndex >= chunks.length) {
        setState((prev) => ({ ...prev, status: 'idle', currentTime: prev.duration }));
        return;
      }

      setState((prev) => ({
        ...prev,
        status: 'loading',
        chunkIndex,
        totalChunks: chunks.length,
        error: null,
      }));

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: chunks[chunkIndex],
            voice,
            style,
            languageCode,
          }),
          signal: controller.signal,
        });

        const payload = await res.json();
        if (runId !== activeRunIdRef.current) return;

        if (!res.ok) {
          throw new Error(payload?.error || 'Could not synthesize speech audio.');
        }

        clearObjectUrl();
        const url = base64ToBlobUrl(payload.audioBase64, payload.mimeType || 'audio/wav');
        objectUrlRef.current = url;

        if (!audioRef.current) {
          audioRef.current = new Audio();
        }
        const audio = audioRef.current;
        audio.src = url;
        audio.playbackRate = rate;

        audio.onloadedmetadata = () => {
          if (runId !== activeRunIdRef.current) return;
          setState((prev) => ({ ...prev, duration: audio.duration || 0 }));
        };
        audio.ontimeupdate = () => {
          if (runId !== activeRunIdRef.current) return;
          setState((prev) => ({ ...prev, currentTime: audio.currentTime || 0 }));
        };
        audio.onended = () => {
          if (runId !== activeRunIdRef.current) return;
          if (chunkIndex + 1 < chunksRef.current.length) {
            void playStudioChunk(runId, chunkIndex + 1, voice, style, rate, languageCode);
          } else {
            setState((prev) => ({ ...prev, status: 'idle', currentTime: prev.duration }));
          }
        };
        audio.onerror = () => {
          if (runId !== activeRunIdRef.current) return;
          setState((prev) => ({
            ...prev,
            status: 'error',
            error: 'Audio playback failed. You can download the WAV file or switch to Browser Voice.',
          }));
        };

        setState((prev) => ({
          ...prev,
          status: 'playing',
          audioUrl: url,
          currentTime: 0,
          error: null,
        }));

        await audio.play();
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || runId !== activeRunIdRef.current) return;
        const message = (err as Error)?.message || 'Unable to generate speech audio.';
        setState((prev) => ({
          ...prev,
          status: 'error',
          error: message,
        }));
      }
    },
    [clearObjectUrl]
  );

  const speak = useCallback(
    (opts: {
      title: string;
      text: string;
      languageCode?: string;
      engine?: TtsEngine;
      voice?: TtsVoice;
      style?: TtsStyle;
      rate?: number;
    }) => {
      const cleanText = opts.text.trim();
      if (!cleanText) return;

      stopAllInternal();
      clearObjectUrl();

      const nextEngine = opts.engine ?? stateRef.current.engine;
      const nextVoice = opts.voice ?? stateRef.current.voice;
      const nextStyle = opts.style ?? stateRef.current.style;
      const nextRate = opts.rate ?? stateRef.current.rate;
      const nextLang = opts.languageCode || 'en';
      const chunks = chunkTextForSpeech(cleanText, nextEngine === 'studio' ? 1800 : 1200);
      chunksRef.current = chunks;

      const runId = activeRunIdRef.current;

      setState({
        status: nextEngine === 'studio' ? 'loading' : 'playing',
        engine: nextEngine,
        voice: nextVoice,
        style: nextStyle,
        rate: nextRate,
        title: opts.title,
        text: cleanText,
        languageCode: nextLang,
        currentTime: 0,
        duration: 0,
        chunkIndex: 0,
        totalChunks: chunks.length,
        audioUrl: null,
        error: null,
      });

      if (nextEngine === 'browser') {
        playBrowserChunk(runId, 0, nextRate, nextLang);
      } else {
        void playStudioChunk(runId, 0, nextVoice, nextStyle, nextRate, nextLang);
      }
    },
    [stopAllInternal, clearObjectUrl, playBrowserChunk, playStudioChunk]
  );

  const togglePlayPause = useCallback(() => {
    const cur = stateRef.current;
    if (cur.status === 'idle' && cur.text) {
      speak({
        title: cur.title,
        text: cur.text,
        languageCode: cur.languageCode,
        engine: cur.engine,
        voice: cur.voice,
        style: cur.style,
        rate: cur.rate,
      });
      return;
    }

    if (cur.engine === 'browser' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (cur.status === 'playing') {
        window.speechSynthesis.pause();
        setState((prev) => ({ ...prev, status: 'paused' }));
      } else if (cur.status === 'paused') {
        window.speechSynthesis.resume();
        setState((prev) => ({ ...prev, status: 'playing' }));
      }
      return;
    }

    const audio = audioRef.current;
    if (!audio || !cur.audioUrl) return;
    if (cur.status === 'playing') {
      audio.pause();
      setState((prev) => ({ ...prev, status: 'paused' }));
    } else if (cur.status === 'paused') {
      void audio.play();
      setState((prev) => ({ ...prev, status: 'playing' }));
    }
  }, [speak]);

  const seek = useCallback((seconds: number) => {
    if (stateRef.current.engine !== 'studio' || !audioRef.current) return;
    audioRef.current.currentTime = Math.max(0, Math.min(seconds, audioRef.current.duration || seconds));
    setState((prev) => ({ ...prev, currentTime: audioRef.current?.currentTime || 0 }));
  }, []);

  const setEngine = useCallback((engine: TtsEngine) => {
    setState((prev) => ({ ...prev, engine, error: null }));
  }, []);

  const setVoice = useCallback((voice: TtsVoice) => {
    setState((prev) => ({ ...prev, voice }));
  }, []);

  const setStyle = useCallback((style: TtsStyle) => {
    setState((prev) => ({ ...prev, style }));
  }, []);

  const setRate = useCallback((rate: number) => {
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
    setState((prev) => ({ ...prev, rate }));
  }, []);

  useEffect(() => {
    return () => {
      stopAllInternal();
      clearObjectUrl();
    };
  }, [stopAllInternal, clearObjectUrl]);

  return {
    state,
    speak,
    stop,
    dismiss,
    togglePlayPause,
    seek,
    setEngine,
    setVoice,
    setStyle,
    setRate,
  };
}
