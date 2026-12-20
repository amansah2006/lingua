# LinguaRead

**Understand any document, website, or spoken language — all in one fast, multilingual AI workspace.**

LinguaRead lets you upload virtually any file type, scrape structured data from public website links, run live web research, chat with your documents, transcribe or translate live speech in real time, and listen to crisp multilingual text-to-speech — with Google Sign-In cloud sync and a clean History library across devices.

**[Live Preview](https://ais-pre-ljsm32qo7brocvcgeoew62-1026924826046.asia-northeast1.run.app)** · **[Dev Server](https://ais-dev-ljsm32qo7brocvcgeoew62-1026924826046.asia-northeast1.run.app)**

---

## Preview

### Multilingual Upload & Web Scraper Workspace
![LinguaRead Upload and Web Scraper Workspace](docs/preview-workspace.png)

### AI Chat with Role Presets & Document Context
![LinguaRead AI Chat](docs/preview-chat.png)

### Live Voice Studio — Dark Mode Translation & Transcription
![LinguaRead Live Voice Studio Dark Mode](docs/preview-live-dark.png)

---

## Key Features

- **Universal File Analysis (100+ Languages & Scripts)**
  Upload PDFs, Word documents (`.docx`, `.doc`, `.odt`, `.rtf`), spreadsheets (`.xlsx`, `.csv`, `.ods`), presentations (`.pptx`, `.odp`), EPUBs, images/scans (OCR), audio, video, code files, or pasted text up to 25 MB. Returns structured summaries, section outlines, sentiment, key figures/KPIs, named entities, action items, credibility notes, and RTL-aware original text.
- **Website Link Analysis & Web Scraper Studio**
  Paste any public HTTP/HTTPS URL to preview and extract clean article text, metadata, heading hierarchy, safe links, tables, and images — exportable as JSON or CSV, with SSRF protection built in.
- **AI Chat with Optional Search Grounding**
  Multi-turn assistant powered by `gemini-helium` and `gemini-3.5-flash-lite` with customizable reasoning depth, role presets (*Document Analyst*, *Research Assistant*, *Language Tutor*, *Executive Strategist*, *Technical Reviewer*), optional active document attachment, and a toggleable Google Search grounding mode with clickable citations.
- **Web Research Studio**
  Break complex topics into an editable search plan, track step-by-step SSE progress, export structured Markdown reports, listen aloud, and save reports directly to your library. Falls back gracefully to structured model synthesis if live Search quota is unavailable on your API key tier.
- **Live Voice Studio (Real-Time WebSocket Audio)**
  - **Live Transcription** (`gemini-3.5-transcribe-live`): Stream 16 kHz microphone audio for interim and final multilingual transcription, copy/download `.txt`, or analyze directly in the workspace.
  - **Live Translation** (`gemini-4-live-translate`): Real-time speech-to-speech interpretation with dual live transcripts and gapless 24 kHz PCM playback (mirror speaker voice or select a preset voice).
- **Read Aloud Studio & Persistent Audio Dock**
  Generate natural multilingual speech using Gemini Studio Voices (`gemini-3.8-flash-lite-tts`) with seamless fallback to the browser Web Speech API, adjustable pace, and voice styles.
- **History & Cloud Sync**
  Sign in with Google (Firebase Auth + Firestore) to sync your analyzed document library, web scrapes, translations, and Q&A history across sessions, or browse right away in local guest mode.
- **9-Language Navigation (incl. RTL)**
  Switch the menu language between English, Hindi, Spanish, French, German, Japanese, Chinese, Arabic (RTL), and Portuguese directly from the sidebar.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons |
| Backend | Express 4, Node.js (`tsx`), Multer (in-memory), WebSockets (`ws`) |
| AI & Speech | `@google/genai` (Interactions API, Search Grounding, Audio Transcription, TTS, Live API) |
| File Parsing | `mammoth` (DOCX), `jszip` (XLSX, PPTX, ODF, EPUB), native multimodal ingestion |
| Auth & Storage | Firebase Auth (Google Sign-In) & Cloud Firestore |

---

## Project Structure

The repository cleanly separates **environment configuration**, **backend server code**, and **frontend React code**:

| Location | Purpose |
| --- | --- |
| `.env.example` | Clearly sectioned environment template (Backend secret, App URL, Frontend notes) |
| `server.ts` | Thin Express + Vite entry point wiring routes, WebSockets, and static hosting |
| `backend/` | **All backend code** — Gemini clients, middleware, REST/SSE routes, extractors, WebSockets |
| `src/` | **All frontend code** — React 19 UI, hooks, i18n navigation, Firebase client, types & utilities |
| `public/` | Static assets (`favicon.svg`) |
| `docs/` | Preview screenshots used in this README |

```text
├── .env.example               # Environment variables template (copy to .env locally)
├── server.ts                  # Server bootstrapper (API + WebSockets + Vite/static)
├── backend/                   # ── BACKEND (Node.js / Express) ──
│   ├── config/gemini.ts       # @google/genai clients (default, audio v1beta, live v1beta)
│   ├── middleware/
│   │   └── errorHandler.ts    # Security headers, JSON 404 & Multer/syntax error handlers
│   ├── routes/api.ts          # REST & SSE endpoints (/analyze, /scrape, /chat, /research, /tts)
│   ├── services/
│   │   ├── analysisService.ts # Structured analysis schema, citation parser & Gemini runner
│   │   ├── extract.ts         # Universal in-memory file extractor (docs, office, media, code)
│   │   └── fetchUrl.ts        # SSRF-safe public HTTP/HTTPS scraper & redirect guard
│   └── ws/liveWs.ts           # WebSocket bridges for /ws/transcribe and /ws/translate
├── src/                       # ── FRONTEND (React 19 / Vite 8 / Tailwind v4) ──
│   ├── main.tsx               # Frontend entry point
│   ├── App.tsx                # Workspace shell, navigation, auth sync & view routing
│   ├── index.css              # Tailwind CSS v4 styles & typography
│   ├── components/            # UploadZone, AnalysisView, AiChatView, ResearchView, LiveStudioView, HistoryView, etc.
│   ├── data/sampleDocs.ts     # Multilingual sample documents for instant exploration
│   ├── hooks/useSpeechPlayer.ts
│   ├── i18n/                  # Multilingual navigation strings (9 languages incl. Hindi & Arabic RTL)
│   ├── lib/                   # Firebase client initialization & Firestore sync helpers
│   ├── types/document.ts      # Shared domain types & language/voice catalogs
│   └── utils/                 # File classification, URL security, history/CSV export, PCM audio + unit tests
├── firestore.rules            # Per-user Firestore security rules
├── firebase-blueprint.json    # Firestore data model blueprint
└── docs/                      # README preview screenshots
```

---

## Running Locally

### 1. Clone & install dependencies

```bash
git clone <your-repo-url>
cd <repo-folder>
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and add your Gemini API key:

```bash
cp .env.example .env
```

```env
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
APP_URL="http://localhost:3000"
```

### 3. Start the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Scripts & Verification

```bash
npm run dev      # Run full-stack Express + Vite server on port 3000
npm run lint     # Type-check with TypeScript (tsc --noEmit)
npm run build    # Build production frontend bundle to dist/
npm start        # Start production server

# Run pure logic unit tests (file types, SSRF guard, history/CSV export, PCM audio, i18n)
npx tsx --test src/utils/fileTypes.test.ts src/utils/urlSecurity.test.ts src/utils/historyExport.test.ts src/utils/pcmAudio.test.ts src/i18n/uiStrings.test.ts
```

---

## API Overview

| Endpoint | Method | Description |
| --- | --- | --- |
| `/api/health` | `GET` | Service health check |
| `/api/analyze` | `POST` | Analyze uploaded files (multipart) or pasted text |
| `/api/scrape` | `POST` | Quick-scrape structured data from a public URL |
| `/api/analyze-url` | `POST` | Fetch, scrape, and run full AI analysis on a URL |
| `/api/translate` | `POST` | Translate document text and summary |
| `/api/ask` | `POST` | Grounded Q&A against an analyzed document |
| `/api/tts` | `POST` | Synthesize multilingual audio via Gemini TTS |
| `/api/chat` | `POST` | Multi-turn AI Chat with optional Search Grounding |
| `/api/research/plan` | `POST` | Draft a 4-angle research plan |
| `/api/research/run` | `POST` | Stream multi-step research progress & report (SSE) |
| `/ws/transcribe` | `WS` | Live 16 kHz PCM transcription stream |
| `/ws/translate` | `WS` | Live 16 kHz PCM in / 24 kHz PCM out translation stream |

---

## License

Licensed under the Apache-2.0 License.
