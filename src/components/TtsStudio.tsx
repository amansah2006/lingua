import { useState } from 'react';
import { Volume2, Square, Trash2 } from 'lucide-react';
import type { TtsEngine, TtsStyle, TtsVoice } from '../types/document';
import {
  SUPPORTED_TARGET_LANGUAGES,
  TTS_STYLES,
  TTS_VOICES,
} from '../types/document';
import { computeTextStats, isRtlLanguageCode } from '../utils/fileTypes';

interface TtsStudioProps {
  engine: TtsEngine;
  voice: TtsVoice;
  style: TtsStyle;
  rate: number;
  isBusy: boolean;
  onEngineChange: (engine: TtsEngine) => void;
  onVoiceChange: (voice: TtsVoice) => void;
  onStyleChange: (style: TtsStyle) => void;
  onRateChange: (rate: number) => void;
  onSpeak: (title: string, text: string, languageCode: string) => void;
  onStop: () => void;
}

const PRESETS = [
  {
    label: 'English',
    code: 'en',
    text: 'Welcome to LinguaRead. Paste any article, contract, translation, or study note here to hear it read aloud with clear, natural phrasing.',
  },
  {
    label: '日本語',
    code: 'ja',
    text: 'ようこそLinguaReadへ。日本語のニュースや技術文書、メモを自然な音声で読み上げます。学習スピードの調整も可能です。',
  },
  {
    label: 'Español',
    code: 'es',
    text: 'Bienvenido a LinguaRead. Pega cualquier texto en español o en otro idioma para escucharlo con una entonación clara y natural.',
  },
  {
    label: 'العربية',
    code: 'ar',
    text: 'مرحباً بك في LinguaRead. يمكنك لصق أي نص عربي أو بلغة أخرى للاستماع إليه بصوت واضح وطبيعي مع إمكانية التحكم في السرعة.',
  },
  {
    label: 'हिन्दी',
    code: 'hi',
    text: 'LinguaRead में आपका स्वागत है। किसी भी दस्तावेज़ या अनुच्छेद को यहाँ पेस्ट करें और स्पष्ट, स्वाभाविक आवाज़ में सुनें।',
  },
];

export function TtsStudio({
  engine,
  voice,
  style,
  rate,
  isBusy,
  onEngineChange,
  onVoiceChange,
  onStyleChange,
  onRateChange,
  onSpeak,
  onStop,
}: TtsStudioProps) {
  const [text, setText] = useState(PRESETS[0].text);
  const [languageCode, setLanguageCode] = useState('en');
  const stats = computeTextStats(text);
  const isRtl = isRtlLanguageCode(languageCode);

  const handlePreset = (preset: (typeof PRESETS)[number]) => {
    setText(preset.text);
    setLanguageCode(preset.code);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-8 sm:py-10">
      <div className="max-w-2xl mb-6">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Read Aloud Studio
        </h1>
        <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-400">
          Convert any multilingual text into natural spoken audio. Choose Studio Voice for
          downloadable WAV audio or Browser Voice for instant offline playback.
        </p>
      </div>

      {/* Quick multilingual presets */}
      <div className="flex flex-wrap items-center gap-2 mb-5">
        <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">Try sample:</span>
        {PRESETS.map((preset) => (
          <button
            key={preset.code}
            type="button"
            onClick={() => handlePreset(preset)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              languageCode === preset.code && text === preset.text
                ? 'border-[#1E3A8A] bg-blue-50 text-blue-900 dark:border-blue-400 dark:bg-blue-950/40 dark:text-blue-200'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141821] text-slate-700 dark:text-slate-300 hover:border-slate-300'
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Composer card */}
      <div className="rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
        {/* Controls row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label htmlFor="tts-engine" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Engine
            </label>
            <select
              id="tts-engine"
              value={engine}
              onChange={(e) => onEngineChange(e.target.value as TtsEngine)}
              className="w-full h-9 px-2.5 text-xs bg-slate-50 dark:bg-[#0C0F14] border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
            >
              <option value="studio">Studio Voice (WAV)</option>
              <option value="browser">Browser Voice</option>
            </select>
          </div>

          <div>
            <label htmlFor="tts-lang" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Language
            </label>
            <select
              id="tts-lang"
              value={languageCode}
              onChange={(e) => setLanguageCode(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-slate-50 dark:bg-[#0C0F14] border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
            >
              {SUPPORTED_TARGET_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tts-voice" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Voice
            </label>
            <select
              id="tts-voice"
              value={voice}
              disabled={engine !== 'studio'}
              onChange={(e) => onVoiceChange(e.target.value as TtsVoice)}
              className="w-full h-9 px-2.5 text-xs bg-slate-50 dark:bg-[#0C0F14] border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 disabled:opacity-50"
            >
              {TTS_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} ({v.tone.split(',')[0]})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tts-style" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Delivery Style
            </label>
            <select
              id="tts-style"
              value={style}
              disabled={engine !== 'studio'}
              onChange={(e) => onStyleChange(e.target.value as TtsStyle)}
              className="w-full h-9 px-2.5 text-xs bg-slate-50 dark:bg-[#0C0F14] border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 disabled:opacity-50"
            >
              {TTS_STYLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Text area */}
        <div>
          <label htmlFor="tts-input-text" className="sr-only">
            Text to convert to speech
          </label>
          <textarea
            id="tts-input-text"
            rows={8}
            dir={isRtl ? 'rtl' : 'ltr'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type or paste any text to read aloud..."
            className="w-full p-4 font-serif text-[17px] leading-[1.7] bg-slate-50 dark:bg-[#0C0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30 resize-y"
          />
        </div>

        {/* Footer action bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <span>{stats.wordCount} words</span>
            <span aria-hidden="true">·</span>
            <span>{stats.charCount} chars</span>
            <span aria-hidden="true">·</span>
            <label htmlFor="tts-rate" className="font-sans">
              Speed
            </label>
            <select
              id="tts-rate"
              value={String(rate)}
              onChange={(e) => onRateChange(Number(e.target.value))}
              className="h-7 px-1.5 text-xs font-mono bg-slate-50 dark:bg-[#0C0F14] border border-slate-200 dark:border-slate-800 rounded text-slate-800 dark:text-slate-200"
            >
              <option value="0.75">0.75x</option>
              <option value="1">1x</option>
              <option value="1.25">1.25x</option>
              <option value="1.5">1.5x</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setText('')}
              aria-label="Clear text"
              className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>

            {isBusy && (
              <button
                type="button"
                onClick={onStop}
                className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 text-sm font-medium transition-colors whitespace-nowrap"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Stop</span>
              </button>
            )}

            <button
              type="button"
              disabled={!text.trim()}
              onClick={() =>
                onSpeak(
                  `Read Aloud (${languageCode.toUpperCase()})`,
                  text,
                  languageCode
                )
              }
              className="h-10 px-5 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Volume2 className="w-4 h-4" />
              <span>Speak Text</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
