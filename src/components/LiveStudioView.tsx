import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileSearch,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SUPPORTED_TARGET_LANGUAGES, TTS_VOICES } from '../types/document';
import {
  base64Int16ToFloat32,
  downsampleBuffer,
  float32ToInt16Base64,
} from '../utils/pcmAudio';

interface LiveStudioViewProps {
  onAnalyzeTranscript: (title: string, text: string) => void;
}

type StudioTab = 'transcribe' | 'translate';

function buildWsUrl(pathname: string, params: Record<string, string>): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const query = new URLSearchParams(params).toString();
  return `${protocol}//${window.location.host}${pathname}${query ? `?${query}` : ''}`;
}

export function LiveStudioView({ onAnalyzeTranscript }: LiveStudioViewProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>('transcribe');

  // Shared connection status
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  // Transcription state
  const [sourceLangHint, setSourceLangHint] = useState('');
  const [finalTranscript, setFinalTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [copiedTranscript, setCopiedTranscript] = useState(false);

  // Translation state
  const [targetLang, setTargetLang] = useState('es');
  const [voiceOption, setVoiceOption] = useState('mirror');
  const [mutedOutput, setMutedOutput] = useState(false);
  const [translatedInputLog, setTranslatedInputLog] = useState('');
  const [translatedOutputLog, setTranslatedOutputLog] = useState('');

  // Mutable refs for audio callbacks (prevent stale closures)
  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const mutedRef = useRef<boolean>(false);

  useEffect(() => {
    mutedRef.current = mutedOutput;
  }, [mutedOutput]);

  const stopSession = () => {
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'stop' }));
        }
        ws.close();
      } catch {
        // Ignore
      }
    }

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => undefined);
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => undefined);
      outputCtxRef.current = null;
    }
    nextPlayTimeRef.current = 0;
    setInterimTranscript('');
    setStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
  };

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, []);

  const queuePcm24kPlayback = (base64Pcm: string) => {
    if (mutedRef.current) return;
    let ctx = outputCtxRef.current;
    if (!ctx) {
      ctx = new AudioContext({ sampleRate: 24000 });
      outputCtxRef.current = ctx;
      nextPlayTimeRef.current = ctx.currentTime;
    }
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    const samples = base64Int16ToFloat32(base64Pcm);
    if (samples.length === 0) return;

    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startTime = Math.max(ctx.currentTime, nextPlayTimeRef.current);
    source.start(startTime);
    nextPlayTimeRef.current = startTime + buffer.duration;
  };

  const startSession = async (mode: StudioTab) => {
    stopSession();
    setError(null);
    setStatus('connecting');

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone capture is not supported in this browser.');
      setStatus('error');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      streamRef.current = stream;

      const wsUrl =
        mode === 'transcribe'
          ? buildWsUrl('/ws/transcribe', sourceLangHint ? { lang: sourceLangHint } : {})
          : buildWsUrl('/ws/translate', {
              target: targetLang,
              ...(voiceOption !== 'mirror' ? { voice: voiceOption } : {}),
            });

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      inputCtxRef.current = inputCtx;

      ws.onopen = () => {
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (event) => {
          const activeWs = wsRef.current;
          if (!activeWs || activeWs.readyState !== WebSocket.OPEN) return;
          const channel = event.inputBuffer.getChannelData(0);
          const downsampled = downsampleBuffer(channel, inputCtx.sampleRate, 16000);
          const audio = float32ToInt16Base64(downsampled);
          activeWs.send(JSON.stringify({ audio }));
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown> = {};
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }

        if (msg.type === 'ready') {
          setStatus('live');
        } else if (msg.type === 'interim' && typeof msg.interimTranscript === 'string') {
          setInterimTranscript(msg.interimTranscript);
        } else if (msg.type === 'transcript' && typeof msg.transcript === 'string') {
          setInterimTranscript('');
          setFinalTranscript((prev) =>
            prev ? `${prev.trim()} ${msg.transcript}`.trim() : String(msg.transcript).trim()
          );
        } else if (msg.type === 'inputTranscript' && typeof msg.inputTranscript === 'string') {
          setTranslatedInputLog((prev) =>
            prev ? `${prev.trim()} ${msg.inputTranscript}`.trim() : String(msg.inputTranscript).trim()
          );
        } else if (msg.type === 'outputTranscript' && typeof msg.outputTranscript === 'string') {
          setTranslatedOutputLog((prev) =>
            prev ? `${prev.trim()} ${msg.outputTranscript}`.trim() : String(msg.outputTranscript).trim()
          );
        } else if (msg.type === 'audio' && typeof msg.audio === 'string') {
          queuePcm24kPlayback(msg.audio);
        } else if (msg.type === 'interrupted') {
          if (outputCtxRef.current) {
            nextPlayTimeRef.current = outputCtxRef.current.currentTime;
          }
        } else if (msg.type === 'error') {
          setError(String(msg.error || 'Live voice session encountered an error.'));
          setStatus('error');
          stopSession();
        }
      };

      ws.onerror = () => {
        setError('Could not connect to the live voice server. Please try again.');
        setStatus('error');
        stopSession();
      };

      ws.onclose = () => {
        setStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
      };
    } catch (err) {
      const message = (err as Error)?.message || 'Microphone access was denied.';
      setError(message);
      setStatus('error');
      stopSession();
    }
  };

  const handleCopyTranscript = async () => {
    const combined = `${finalTranscript} ${interimTranscript}`.trim();
    if (!combined) return;
    try {
      await navigator.clipboard.writeText(combined);
      setCopiedTranscript(true);
      window.setTimeout(() => setCopiedTranscript(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleDownloadTranscript = () => {
    const combined = `${finalTranscript} ${interimTranscript}`.trim();
    if (!combined) return;
    const blob = new Blob([combined], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `linguaread-transcript-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isActive = status === 'connecting' || status === 'live';

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Live Voice Studio
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Real-time microphone transcription and speech-to-speech translation across languages.
        </p>
      </div>

      {/* Mode switcher */}
      <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-[#141821] border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => {
            if (isActive) stopSession();
            setError(null);
            setActiveTab('transcribe');
          }}
          className={`px-4 py-2 rounded-md text-xs font-medium inline-flex items-center gap-2 transition-colors ${
            activeTab === 'transcribe'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <Mic className="w-3.5 h-3.5" />
          <span>Live Transcription</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (isActive) stopSession();
            setError(null);
            setActiveTab('translate');
          }}
          className={`px-4 py-2 rounded-md text-xs font-medium inline-flex items-center gap-2 transition-colors ${
            activeTab === 'translate'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <Languages className="w-3.5 h-3.5" />
          <span>Live Translation</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {activeTab === 'transcribe' ? (
        <div className="p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141821] space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <label className="block sm:w-64">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Spoken Language Hint
              </span>
              <select
                value={sourceLangHint}
                disabled={isActive}
                onChange={(e) => setSourceLangHint(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C0F14] text-xs font-medium text-slate-800 dark:text-slate-200 disabled:opacity-60"
              >
                <option value="">Auto-detect language</option>
                {SUPPORTED_TARGET_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => (isActive ? stopSession() : void startSession('transcribe'))}
              className={`h-10 px-5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors ${
                isActive
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'bg-[#1E3A8A] hover:bg-[#1E40AF] text-white'
              }`}
            >
              {status === 'connecting' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Connecting...</span>
                </>
              ) : status === 'live' ? (
                <>
                  <MicOff className="w-4 h-4" />
                  <span>Stop Recording</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  <span>Start Live Transcription</span>
                </>
              )}
            </button>
          </div>

          <div className="min-h-[220px] max-h-[380px] overflow-y-auto p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0C0F14] text-sm leading-relaxed">
            {finalTranscript || interimTranscript ? (
              <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                {finalTranscript}
                {interimTranscript && (
                  <span className="text-slate-400 dark:text-slate-500">
                    {finalTranscript ? ' ' : ''}
                    {interimTranscript}
                  </span>
                )}
              </p>
            ) : (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                {status === 'live'
                  ? 'Listening... start speaking into your microphone.'
                  : 'Live transcript will appear here as you speak. Works with any spoken language.'}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!finalTranscript.trim()}
                onClick={() => void handleCopyTranscript()}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1.5"
              >
                {copiedTranscript ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedTranscript ? 'Copied' : 'Copy'}</span>
              </button>

              <button
                type="button"
                disabled={!finalTranscript.trim()}
                onClick={handleDownloadTranscript}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .txt</span>
              </button>

              {finalTranscript.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setFinalTranscript('');
                    setInterimTranscript('');
                  }}
                  className="h-8 px-2.5 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                >
                  Clear
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={!finalTranscript.trim()}
              onClick={() =>
                onAnalyzeTranscript(
                  `Live Transcript (${new Date().toLocaleDateString()})`,
                  finalTranscript.trim()
                )
              }
              className="h-8 px-3.5 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] disabled:opacity-40 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <FileSearch className="w-3.5 h-3.5" />
              <span>Analyze Transcript</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141821] space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <label className="block">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Translate Speech Into
              </span>
              <select
                value={targetLang}
                disabled={isActive}
                onChange={(e) => setTargetLang(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C0F14] text-xs font-medium text-slate-800 dark:text-slate-200 disabled:opacity-60"
              >
                {SUPPORTED_TARGET_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label} ({lang.nativeLabel})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Output Voice
              </span>
              <select
                value={voiceOption}
                disabled={isActive}
                onChange={(e) => setVoiceOption(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C0F14] text-xs font-medium text-slate-800 dark:text-slate-200 disabled:opacity-60"
              >
                <option value="mirror">Mirror Speaker Voice</option>
                {TTS_VOICES.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.label} ({voice.tone})
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMutedOutput((v) => !v)}
                aria-label={mutedOutput ? 'Unmute translated audio' : 'Mute translated audio'}
                className="h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C0F14] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
              >
                {mutedOutput ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => (isActive ? stopSession() : void startSession('translate'))}
                className={`flex-1 h-9 px-4 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : 'bg-[#1E3A8A] hover:bg-[#1E40AF] text-white'
                }`}
              >
                {status === 'connecting' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Connecting...</span>
                  </>
                ) : status === 'live' ? (
                  <>
                    <MicOff className="w-3.5 h-3.5" />
                    <span>Stop Interpreter</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    <span>Start Interpreter</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Original Speech
              </div>
              <div className="min-h-[180px] max-h-[300px] overflow-y-auto p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0C0F14] text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                {translatedInputLog || (
                  <span className="text-xs text-slate-400 dark:text-slate-500">
                    {status === 'live'
                      ? 'Speak naturally into your microphone...'
                      : 'Source speech transcript appears here.'}
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Translated Output (
                {SUPPORTED_TARGET_LANGUAGES.find((l) => l.code === targetLang)?.label || targetLang})
              </div>
              <div className="min-h-[180px] max-h-[300px] overflow-y-auto p-3.5 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 text-sm leading-relaxed text-slate-900 dark:text-slate-100">
                {translatedOutputLog || (
                  <span className="text-xs text-slate-400 dark:text-slate-500">
                    Real-time translated text and spoken audio play automatically.
                  </span>
                )}
              </div>
            </div>
          </div>

          {(translatedInputLog || translatedOutputLog) && (
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setTranslatedInputLog('');
                  setTranslatedOutputLog('');
                }}
                className="text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              >
                Clear session text
              </button>
              <button
                type="button"
                onClick={() =>
                  onAnalyzeTranscript(
                    `Live Translation (${SUPPORTED_TARGET_LANGUAGES.find((l) => l.code === targetLang)?.label || targetLang})`,
                    translatedOutputLog || translatedInputLog
                  )
                }
                className="h-8 px-3.5 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <FileSearch className="w-3.5 h-3.5" />
                <span>Analyze Translation</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
