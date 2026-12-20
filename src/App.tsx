/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Coins, LogIn, Menu, Moon, Sun, Upload } from 'lucide-react';
import type {
  AnalysisDepth,
  AnalysisFocus,
  CreditActionType,
  CreditWallet,
  FileCategory,
  QaMessage,
  SavedDocument,
  SourceKind,
} from './types/document';
import { SAMPLE_DOCUMENTS } from './data/sampleDocs';
import { classifyFile, computeTextStats } from './utils/fileTypes';
import {
  LRC_REWARDS,
  LRC_SYMBOL,
  applyCreditTransaction,
  createCreditTransaction,
} from './utils/credits';
import {
  loadGuestWallet,
  loadSavedDocuments,
  loadThemePreference,
  saveDocuments,
  saveGuestWallet,
  saveThemePreference,
} from './utils/storage';
import { auth, googleProvider, testConnection } from './lib/firebase';
import {
  deleteUserDocument,
  fetchUserDocuments,
  fetchUserWallet,
  recordCreditTransaction,
  saveUserDocument,
  updateUserDocumentMeta,
  upsertUserProfile,
} from './lib/firestoreSync';
import { useSpeechPlayer } from './hooks/useSpeechPlayer';
import { Sidebar, type WorkspaceView } from './components/Sidebar';
import {
  UploadZone,
  type ScrapeOptionsInput,
  type ScrapePreviewResult,
} from './components/UploadZone';
import { AnalysisView } from './components/AnalysisView';
import { AiChatView } from './components/AiChatView';
import { ResearchView } from './components/ResearchView';
import { LiveStudioView } from './components/LiveStudioView';
import { TtsStudio } from './components/TtsStudio';
import { HistoryWalletView } from './components/HistoryWalletView';
import { AudioDock } from './components/AudioDock';
import { AuthModal } from './components/AuthModal';

function buildInitialDocs(): SavedDocument[] {
  const stored = loadSavedDocuments();
  if (stored.length > 0) return stored;
  return SAMPLE_DOCUMENTS;
}

export default function App() {
  const [documents, setDocuments] = useState<SavedDocument[]>(() => buildInitialDocs());
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<WorkspaceView>('workspace');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FileCategory>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadThemePreference());
  const [summaryLanguage, setSummaryLanguage] = useState('English');
  const [depth, setDepth] = useState<AnalysisDepth>('standard');
  const [focusMode, setFocusMode] = useState<AnalysisFocus>('comprehensive');

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [isScrapingPreview, setIsScrapingPreview] = useState(false);
  const [scrapePreview, setScrapePreview] = useState<ScrapePreviewResult | null>(null);
  const [isTranslating, setIsTranslating] = useState(false);
  const [translationError, setTranslationError] = useState<string | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);

  // LinguaRead Credits (LRC) wallet state
  const [wallet, setWallet] = useState<CreditWallet>(() => loadGuestWallet());
  const [creditToast, setCreditToast] = useState<{ amount: number; label: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Firebase Auth & Cloud Sync state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const speech = useSpeechPlayer();

  // Startup Firestore connectivity check
  useEffect(() => {
    void testConnection();
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Auth readiness listener + load user's private cloud documents & LRC wallet
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setDocuments(buildInitialDocs());
        setWallet(loadGuestWallet());
        return;
      }

      setIsSyncing(true);
      try {
        const profileTotals = await upsertUserProfile(nextUser, summaryLanguage);
        const [cloudDocs, cloudWallet] = await Promise.all([
          fetchUserDocuments(nextUser.uid),
          fetchUserWallet(nextUser.uid, profileTotals),
        ]);
        setWallet(cloudWallet);

        if (cloudDocs.length > 0) {
          const cloudIds = new Set(cloudDocs.map((d) => d.id));
          const merged = [
            ...cloudDocs,
            ...SAMPLE_DOCUMENTS.filter((s) => !cloudIds.has(s.id)),
          ];
          setDocuments(merged);
        } else {
          setDocuments(SAMPLE_DOCUMENTS);
        }
      } catch (err) {
        console.error('Could not sync cloud library:', err);
      } finally {
        setIsSyncing(false);
      }
    });
    return unsubscribe;
  }, []);

  // Sync Tailwind dark class on root <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveThemePreference(theme);
  }, [theme]);

  // Persist guest documents and wallet locally when signed out
  useEffect(() => {
    if (!user) {
      saveDocuments(documents);
    }
  }, [documents, user]);

  useEffect(() => {
    if (!user) {
      saveGuestWallet(wallet);
    }
  }, [wallet, user]);

  const awardCredits = (action: CreditActionType, referenceTitle: string) => {
    const tx = createCreditTransaction(action, referenceTitle);
    setWallet((prev) => applyCreditTransaction(prev, tx));
    setCreditToast({ amount: tx.amount, label: tx.label });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setCreditToast(null), 3200);

    if (user) {
      void recordCreditTransaction(user.uid, tx, true).catch((err) => {
        console.error('Failed to sync LRC transaction:', err);
      });
    }
    return tx.amount;
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setAuthModalOpen(false);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Sign-in popup was closed before completing.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Your browser blocked the sign-in popup. Please allow popups and try again.');
      } else {
        setAuthError('Could not complete Google sign-in. Please try again.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setActiveDocId(null);
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  };

  const activeDoc = documents.find((d) => d.id === activeDocId) || null;
  const dockVisible = speech.state.status !== 'idle' || Boolean(speech.state.title);

  const saveNewAnalyzedDocument = (
    payload: {
      fileName: string;
      fileSize: number;
      mimeType: string;
      analysis: SavedDocument['analysis'];
    },
    sourceKind: SourceKind,
    creditAction: CreditActionType
  ) => {
    const creditsEarned = LRC_REWARDS[creditAction].amount;
    const stats = computeTextStats(payload.analysis.extractedText);
    const newDoc: SavedDocument = {
      id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      fileName: payload.fileName,
      fileSize: payload.fileSize,
      mimeType: payload.mimeType,
      category: classifyFile(payload.fileName, payload.mimeType),
      uploadedAt: new Date().toISOString(),
      analysis: payload.analysis,
      translations: {},
      qaHistory: [],
      wordCount: stats.wordCount,
      charCount: stats.charCount,
      readingTimeMinutes: stats.readingTimeMinutes,
      sourceKind,
      creditsEarned,
    };
    setDocuments((prev) => [newDoc, ...prev]);
    setActiveDocId(newDoc.id);
    setActiveView('workspace');
    setScrapePreview(null);
    awardCredits(creditAction, payload.analysis.title || payload.fileName);

    if (user) {
      void saveUserDocument(user.uid, newDoc).catch((err) => {
        console.error('Failed to save document to cloud:', err);
      });
    }
  };

  const handleUploadFile = async (file: File) => {
    setAnalyzeError(null);
    setIsAnalyzing(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('summaryLanguage', summaryLanguage);
      formData.append('depth', depth);
      formData.append('focusMode', focusMode);

      const res = await fetch('/api/analyze', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not analyze the uploaded file.');
      }
      saveNewAnalyzedDocument(data, 'file', 'analyze_file');
    } catch (err) {
      setAnalyzeError((err as Error)?.message || 'Upload failed. Please try another file.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleQuickScrape = async (url: string, options: ScrapeOptionsInput) => {
    setAnalyzeError(null);
    setIsScrapingPreview(true);
    try {
      const res = await fetch('/api/scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url,
          includeLinksAndTables: options.includeLinksAndTables,
          includeMetadataAndHeadings: options.includeMetadataAndHeadings,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not scrape that website.');
      }
      setScrapePreview(data);
      awardCredits('quick_scrape', data.title || url);
    } catch (err) {
      setAnalyzeError((err as Error)?.message || 'Failed to scrape the website link.');
    } finally {
      setIsScrapingPreview(false);
    }
  };

  const handleAnalyzeUrl = async (url: string, options: ScrapeOptionsInput) => {
    setAnalyzeError(null);
    setIsAnalyzing(true);
    try {
      const res = await fetch('/api/analyze-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url,
          summaryLanguage,
          depth,
          focusMode,
          includeLinksAndTables: options.includeLinksAndTables,
          includeMetadataAndHeadings: options.includeMetadataAndHeadings,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not analyze that website link.');
      }
      saveNewAnalyzedDocument(data, 'url', 'analyze_url');
    } catch (err) {
      setAnalyzeError((err as Error)?.message || 'Failed to fetch or analyze the website link.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAnalyzeText = async (title: string, text: string) => {
    setAnalyzeError(null);
    setIsAnalyzing(true);
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          text,
          summaryLanguage,
          depth,
          focusMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not analyze the pasted text.');
      }
      saveNewAnalyzedDocument(data, 'paste', 'analyze_text');
    } catch (err) {
      setAnalyzeError((err as Error)?.message || 'Analysis failed. Please try again.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleTranslate = async (targetLanguage: string, targetCode: string) => {
    if (!activeDoc) return;
    setTranslationError(null);
    setIsTranslating(true);
    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: activeDoc.analysis.extractedText,
          summary: activeDoc.analysis.summary,
          targetLanguage,
          targetCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Translation failed.');
      }
      const docId = activeDoc.id;
      const nextTranslations = {
        ...activeDoc.translations,
        [targetCode]: data,
      };
      const updatedDoc: SavedDocument = {
        ...activeDoc,
        translations: nextTranslations,
        isSample: false,
      };
      setDocuments((prev) =>
        prev.map((d) => (d.id === docId ? updatedDoc : d))
      );
      awardCredits('translate', `${activeDoc.analysis.title} → ${targetLanguage}`);

      if (user) {
        if (activeDoc.isSample) {
          void saveUserDocument(user.uid, updatedDoc).catch((err) =>
            console.error('Cloud save failed:', err)
          );
        } else {
          void updateUserDocumentMeta(user.uid, docId, {
            translations: nextTranslations,
            qaHistory: activeDoc.qaHistory,
          }).catch((err) => console.error('Cloud translation sync failed:', err));
        }
      }
    } catch (err) {
      setTranslationError((err as Error)?.message || 'Could not translate this document.');
    } finally {
      setIsTranslating(false);
    }
  };

  const handleAskQuestion = async (question: string) => {
    if (!activeDoc) return;
    setAskError(null);
    setIsAsking(true);

    const userMessage: QaMessage = {
      id: `q-${Date.now()}`,
      role: 'user',
      content: question,
      timestamp: new Date().toISOString(),
    };
    const docId = activeDoc.id;

    setDocuments((prev) =>
      prev.map((d) =>
        d.id === docId ? { ...d, qaHistory: [...d.qaHistory, userMessage] } : d
      )
    );

    try {
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentText: activeDoc.analysis.extractedText,
          documentTitle: activeDoc.analysis.title,
          question,
          history: activeDoc.qaHistory.slice(-6),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not answer your question.');
      }

      const assistantMsg: QaMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: data.answer || 'No answer was returned.',
        timestamp: new Date().toISOString(),
      };
      const nextHistory = [...activeDoc.qaHistory, userMessage, assistantMsg].slice(-40);
      const updatedDoc: SavedDocument = {
        ...activeDoc,
        qaHistory: nextHistory,
        isSample: false,
      };
      setDocuments((prev) =>
        prev.map((d) => (d.id === docId ? updatedDoc : d))
      );
      awardCredits('ask_question', activeDoc.analysis.title);

      if (user) {
        if (activeDoc.isSample) {
          void saveUserDocument(user.uid, updatedDoc).catch((err) =>
            console.error('Cloud save failed:', err)
          );
        } else {
          void updateUserDocumentMeta(user.uid, docId, {
            translations: activeDoc.translations,
            qaHistory: nextHistory,
          }).catch((err) => console.error('Cloud Q&A sync failed:', err));
        }
      }
    } catch (err) {
      setAskError((err as Error)?.message || 'Unable to process your question.');
    } finally {
      setIsAsking(false);
    }
  };

  const handleSpeakWithReward = (title: string, text: string, languageCode: string) => {
    speech.speak({ title, text, languageCode });
    awardCredits('tts_listen', title);
  };

  const handleDeleteDocument = (id: string) => {
    const target = documents.find((d) => d.id === id);
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    if (activeDocId === id) {
      setActiveDocId(null);
    }
    if (user && target && !target.isSample) {
      void deleteUserDocument(user.uid, id).catch((err) =>
        console.error('Failed to delete cloud document:', err)
      );
    }
  };

  const handleSelectSample = (id: string) => {
    const sample = SAMPLE_DOCUMENTS.find((s) => s.id === id);
    if (!sample) return;
    setDocuments((prev) => (prev.some((d) => d.id === id) ? prev : [sample, ...prev]));
    setActiveDocId(id);
    setActiveView('workspace');
    setTranslationError(null);
    setAskError(null);
  };

  const breadcrumb =
    activeView === 'chat'
      ? 'AI Chat'
      : activeView === 'research'
      ? 'Web Research'
      : activeView === 'live'
      ? 'Live Voice'
      : activeView === 'tts'
      ? 'Read Aloud Studio'
      : activeView === 'history'
      ? `History & ${LRC_SYMBOL}`
      : activeDoc
      ? activeDoc.analysis.title
      : 'New Analysis';

  const handleSaveReportAsDocument = (topic: string, report: string, language: string) => {
    const cleanTitle = topic.slice(0, 120);
    saveNewAnalyzedDocument(
      {
        fileName: `${cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) || 'research-report'}.md`,
        fileSize: new Blob([report]).size,
        mimeType: 'text/markdown',
        analysis: {
          detectedLanguage: language,
          languageCode: 'en',
          script: 'Latin',
          direction: 'ltr',
          documentType: 'Web Research Report',
          title: cleanTitle,
          summary: report
            .split('\n')
            .find((l) => l.trim().length > 40 && !l.trim().startsWith('#'))
            ?.trim()
            .slice(0, 420) || report.slice(0, 320),
          keyTakeaways: report
            .split('\n')
            .filter((l) => /^[-*]\s+/.test(l.trim()))
            .slice(0, 5)
            .map((l) => l.trim().replace(/^[-*]\s+/, '').replace(/\*\*/g, '')),
          tone: 'Analytical',
          complexity: 'Intermediate',
          topics: ['Web Research', 'Cited Synthesis'],
          entities: [],
          extractedText: report,
          actionItems: [],
          sentiment: 'Neutral',
          sentimentNote: 'Synthesized from live web search citations.',
          focusMode: 'comprehensive',
        },
      },
      'url',
      'analyze_url'
    );
  };

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] text-[#0F172A] dark:bg-[#0C0F14] dark:text-[#F1F5F9]">
      <Sidebar
        documents={documents}
        activeDocId={activeDocId}
        activeView={activeView}
        lrcBalance={wallet.balance}
        searchQuery={searchQuery}
        categoryFilter={categoryFilter}
        isOpenMobile={mobileMenuOpen}
        user={user}
        authReady={authReady}
        isSyncing={isSyncing}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSearchChange={setSearchQuery}
        onCategoryFilterChange={setCategoryFilter}
        onSelectDocument={(id) => {
          setActiveDocId(id);
          setActiveView('workspace');
          setTranslationError(null);
          setAskError(null);
        }}
        onDeleteDocument={handleDeleteDocument}
        onNewUpload={() => {
          setActiveDocId(null);
          setActiveView('workspace');
          setAnalyzeError(null);
        }}
        onOpenChat={() => setActiveView('chat')}
        onOpenResearch={() => setActiveView('research')}
        onOpenLiveStudio={() => setActiveView('live')}
        onOpenTtsStudio={() => setActiveView('tts')}
        onOpenHistory={() => setActiveView('history')}
        onOpenSignIn={() => {
          setAuthError(null);
          setAuthModalOpen(true);
        }}
        onSignOut={handleSignOut}
      />

      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Clean top workspace header */}
        <header className="sticky top-0 z-20 h-14 bg-white/90 dark:bg-[#11151D]/90 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open document library"
              className="lg:hidden p-2 -ml-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 min-w-0 text-sm">
              <span className="lg:hidden font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
                LinguaRead
              </span>
              <span className="hidden sm:inline lg:hidden text-slate-300 dark:text-slate-700" aria-hidden="true">
                /
              </span>
              <span className="hidden sm:inline text-slate-600 dark:text-slate-300 truncate font-medium">
                {breadcrumb}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveView('history')}
              title={`Open History & ${LRC_SYMBOL} Wallet`}
              className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141821] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-mono font-medium text-slate-800 dark:text-slate-200 tabular-nums transition-colors whitespace-nowrap shrink-0"
            >
              <Coins className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{wallet.balance.toLocaleString()}</span>
              <span className="hidden sm:inline text-slate-500 dark:text-slate-400">{LRC_SYMBOL}</span>
            </button>

            {authReady && !user && (
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setAuthModalOpen(true);
                }}
                aria-label="Sign In"
                className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141821] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign In</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveDocId(null);
                setActiveView('workspace');
                setAnalyzeError(null);
              }}
              aria-label="Upload File"
              className="inline-flex items-center justify-center gap-1.5 h-9 w-9 sm:w-auto sm:px-3.5 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Upload File</span>
            </button>
          </div>
        </header>

        {/* Main view */}
        <main className={`flex-1 ${dockVisible ? 'pb-20' : 'pb-10'}`}>
          {activeView === 'chat' ? (
            <AiChatView
              activeDoc={activeDoc}
              onSpeak={handleSpeakWithReward}
              onEarnReplyCredit={(title) => awardCredits('ask_question', title)}
            />
          ) : activeView === 'research' ? (
            <ResearchView
              onSpeak={handleSpeakWithReward}
              onSaveReportAsDocument={handleSaveReportAsDocument}
            />
          ) : activeView === 'live' ? (
            <LiveStudioView
              onAnalyzeTranscript={(title, text) => {
                void handleAnalyzeText(title, text);
              }}
            />
          ) : activeView === 'tts' ? (
            <TtsStudio
              engine={speech.state.engine}
              voice={speech.state.voice}
              style={speech.state.style}
              rate={speech.state.rate}
              isBusy={
                speech.state.status === 'playing' ||
                speech.state.status === 'paused' ||
                speech.state.status === 'loading'
              }
              onEngineChange={speech.setEngine}
              onVoiceChange={speech.setVoice}
              onStyleChange={speech.setStyle}
              onRateChange={speech.setRate}
              onSpeak={handleSpeakWithReward}
              onStop={speech.stop}
            />
          ) : activeView === 'history' ? (
            <HistoryWalletView
              documents={documents}
              wallet={wallet}
              user={user}
              onSelectDocument={(id) => {
                setActiveDocId(id);
                setActiveView('workspace');
              }}
              onDeleteDocument={handleDeleteDocument}
              onOpenSignIn={() => {
                setAuthError(null);
                setAuthModalOpen(true);
              }}
            />
          ) : activeDoc ? (
            <AnalysisView
              key={activeDoc.id}
              doc={activeDoc}
              onTranslate={handleTranslate}
              onAskQuestion={handleAskQuestion}
              onSpeak={handleSpeakWithReward}
              isTranslating={isTranslating}
              translationError={translationError}
              isAsking={isAsking}
              askError={askError}
              onClearTranslationError={() => setTranslationError(null)}
              onClearAskError={() => setAskError(null)}
            />
          ) : (
            <UploadZone
              sampleDocs={SAMPLE_DOCUMENTS}
              isAnalyzing={isAnalyzing}
              isScrapingPreview={isScrapingPreview}
              scrapePreview={scrapePreview}
              error={analyzeError}
              summaryLanguage={summaryLanguage}
              depth={depth}
              focusMode={focusMode}
              onSummaryLanguageChange={setSummaryLanguage}
              onDepthChange={setDepth}
              onFocusModeChange={setFocusMode}
              onUploadFile={handleUploadFile}
              onAnalyzeUrl={handleAnalyzeUrl}
              onQuickScrape={handleQuickScrape}
              onClearScrapePreview={() => setScrapePreview(null)}
              onAnalyzeText={handleAnalyzeText}
              onSelectSample={handleSelectSample}
              onDismissError={() => setAnalyzeError(null)}
            />
          )}
        </main>
      </div>

      {/* Transient LRC reward toast */}
      {creditToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-40 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium shadow-lg flex items-center gap-2"
        >
          <Coins className="w-3.5 h-3.5 text-amber-400 dark:text-amber-600 shrink-0" />
          <span className="font-mono font-semibold tabular-nums">+{creditToast.amount} {LRC_SYMBOL}</span>
          <span className="opacity-80">{creditToast.label}</span>
        </div>
      )}

      <AudioDock
        state={speech.state}
        onTogglePlayPause={speech.togglePlayPause}
        onStop={speech.stop}
        onDismiss={speech.dismiss}
        onSeek={speech.seek}
        onEngineChange={speech.setEngine}
        onVoiceChange={speech.setVoice}
        onRateChange={speech.setRate}
        onRetryStudio={() =>
          speech.speak({
            title: speech.state.title,
            text: speech.state.text,
            languageCode: speech.state.languageCode,
            engine: 'studio',
          })
        }
      />

      <AuthModal
        isOpen={authModalOpen}
        isLoading={authLoading}
        error={authError}
        onClose={() => setAuthModalOpen(false)}
        onGoogleSignIn={handleGoogleSignIn}
      />
    </div>
  );
}
