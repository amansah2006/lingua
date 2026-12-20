import { Play, Pause, Square, Download, X, Loader2, AlertCircle } from 'lucide-react';
import type { SpeechQueueState, TtsEngine, TtsVoice } from '../types/document';
import { TTS_VOICES } from '../types/document';
import { formatTimeClock, sanitizeFileName } from '../utils/fileTypes';

interface AudioDockProps {
  state: SpeechQueueState;
  onTogglePlayPause: () => void;
  onStop: () => void;
  onDismiss: () => void;
  onSeek: (seconds: number) => void;
  onEngineChange: (engine: TtsEngine) => void;
  onVoiceChange: (voice: TtsVoice) => void;
  onRateChange: (rate: number) => void;
  onRetryStudio: () => void;
}

export function AudioDock({
  state,
  onTogglePlayPause,
  onStop,
  onDismiss,
  onSeek,
  onEngineChange,
  onVoiceChange,
  onRateChange,
  onRetryStudio,
}: AudioDockProps) {
  if (state.status === 'idle' && !state.title) return null;

  const progressMax = state.duration > 0 ? state.duration : 1;
  const progressValue = Math.min(state.currentTime, progressMax);
  const statusText =
    state.status === 'loading'
      ? 'Synthesizing audio'
      : state.status === 'playing'
      ? state.engine === 'studio'
        ? `Playing · ${state.voice}`
        : 'Playing · Browser Voice'
      : state.status === 'paused'
      ? 'Paused'
      : state.status === 'error'
      ? 'Playback error'
      : 'Ready';

  return (
    <div
      role="region"
      aria-label="Read aloud audio player"
      data-testid="audio-dock"
      className="fixed bottom-0 left-0 right-0 lg:left-[268px] z-30 h-16 bg-white/95 dark:bg-[#11151D]/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 px-3 sm:px-6 flex items-center gap-3 sm:gap-4"
    >
      {/* Transport controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onTogglePlayPause}
          disabled={state.status === 'loading'}
          aria-label={state.status === 'playing' ? 'Pause playback' : 'Start or resume playback'}
          className="w-9 h-9 rounded-full bg-[#1E3A8A] hover:bg-[#1E40AF] disabled:opacity-60 text-white flex items-center justify-center transition-colors shrink-0"
        >
          {state.status === 'loading' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : state.status === 'playing' ? (
            <Pause className="w-4 h-4" />
          ) : (
            <Play className="w-4 h-4 ml-0.5" />
          )}
        </button>
        <button
          type="button"
          onClick={onStop}
          aria-label="Stop playback"
          className="w-8 h-8 rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 flex items-center justify-center transition-colors shrink-0"
        >
          <Square className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Title, status, and scrubber */}
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
            {state.title || 'Read Aloud'}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            {formatTimeClock(state.currentTime)} / {formatTimeClock(state.duration)}
          </span>
        </div>

        {state.status === 'error' ? (
          <div className="flex items-center gap-2 text-[11px] text-red-600 dark:text-red-400 mt-0.5 min-w-0">
            <AlertCircle className="w-3 h-3 shrink-0" />
            <span className="truncate">{state.error || 'Could not play audio.'}</span>
            {state.engine === 'browser' && (
              <button
                type="button"
                onClick={onRetryStudio}
                className="text-[#1E3A8A] dark:text-blue-400 font-medium underline underline-offset-2 whitespace-nowrap shrink-0"
              >
                Try Studio Voice
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2 mt-1">
            <input
              type="range"
              aria-label="Playback progress"
              min={0}
              max={progressMax}
              step={0.1}
              value={progressValue}
              onChange={(e) => onSeek(Number(e.target.value))}
              disabled={state.engine !== 'studio' || state.duration <= 0}
              className="w-full h-1 accent-[#1E3A8A] cursor-pointer disabled:opacity-50"
            />
            <span className="hidden sm:inline text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
              {statusText}
              {state.totalChunks > 1 ? ` · ${state.chunkIndex + 1}/${state.totalChunks}` : ''}
            </span>
          </div>
        )}
      </div>

      {/* Engine, voice, and speed controls */}
      <div className="hidden md:flex items-center gap-2 shrink-0">
        <select
          aria-label="Audio engine"
          value={state.engine}
          onChange={(e) => onEngineChange(e.target.value as TtsEngine)}
          className="h-8 px-2 text-xs bg-slate-50 dark:bg-[#0C0F14] border border-slate-200 dark:border-slate-800 rounded-md text-slate-800 dark:text-slate-200"
        >
          <option value="studio">Studio Voice</option>
          <option value="browser">Browser Voice</option>
        </select>

        {state.engine === 'studio' && (
          <select
            aria-label="Voice"
            value={state.voice}
            onChange={(e) => onVoiceChange(e.target.value as TtsVoice)}
            className="h-8 px-2 text-xs bg-slate-50 dark:bg-[#0C0F14] border border-slate-200 dark:border-slate-800 rounded-md text-slate-800 dark:text-slate-200"
          >
            {TTS_VOICES.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        )}

        <select
          aria-label="Playback speed"
          value={String(state.rate)}
          onChange={(e) => onRateChange(Number(e.target.value))}
          className="h-8 px-2 text-xs font-mono bg-slate-50 dark:bg-[#0C0F14] border border-slate-200 dark:border-slate-800 rounded-md text-slate-800 dark:text-slate-200"
        >
          <option value="0.75">0.75x</option>
          <option value="1">1x</option>
          <option value="1.25">1.25x</option>
          <option value="1.5">1.5x</option>
        </select>
      </div>

      {/* Download WAV & Close */}
      <div className="flex items-center gap-1 shrink-0">
        {state.audioUrl && (
          <a
            href={state.audioUrl}
            download={`${sanitizeFileName(state.title || 'linguaread')}.wav`}
            aria-label="Download WAV audio"
            className="p-2 rounded-md text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
          >
            <Download className="w-4 h-4" />
          </a>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Close audio player"
          className="p-2 rounded-md text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
