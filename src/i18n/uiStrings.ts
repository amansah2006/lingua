export type UiLanguageCode =
  | 'en'
  | 'hi'
  | 'es'
  | 'fr'
  | 'de'
  | 'ja'
  | 'zh'
  | 'ar'
  | 'pt';

export interface UiLanguageOption {
  code: UiLanguageCode;
  label: string;
  nativeLabel: string;
  direction: 'ltr' | 'rtl';
}

export interface UiNavigationStrings {
  navNewAnalysis: string;
  navAiChat: string;
  navWebResearch: string;
  navLiveVoice: string;
  navReadAloud: string;
  navHistory: string;
  filterPlaceholder: string;
  filterAll: string;
  filterDocs: string;
  filterData: string;
  filterText: string;
  library: string;
  libraryEmpty: string;
  interfaceLanguage: string;
  signIn: string;
  signInSync: string;
  signedIn: string;
  syncingLibrary: string;
  signOut: string;
  uploadFile: string;
  switchToDark: string;
  switchToLight: string;
  openLibrary: string;
  closeLibrary: string;
}

export const UI_LANGUAGE_OPTIONS: ReadonlyArray<UiLanguageOption> = [
  { code: 'en', label: 'English', nativeLabel: 'English', direction: 'ltr' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', direction: 'ltr' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español', direction: 'ltr' },
  { code: 'fr', label: 'French', nativeLabel: 'Français', direction: 'ltr' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch', direction: 'ltr' },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語', direction: 'ltr' },
  { code: 'zh', label: 'Chinese', nativeLabel: '简体中文', direction: 'ltr' },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية', direction: 'rtl' },
  { code: 'pt', label: 'Portuguese', nativeLabel: 'Português', direction: 'ltr' },
];

export const UI_STRINGS: Record<UiLanguageCode, UiNavigationStrings> = {
  en: {
    navNewAnalysis: 'New Analysis',
    navAiChat: 'AI Chat',
    navWebResearch: 'Web Research',
    navLiveVoice: 'Live Voice',
    navReadAloud: 'Read Aloud Studio',
    navHistory: 'History',
    filterPlaceholder: 'Filter by name or language',
    filterAll: 'All',
    filterDocs: 'Docs',
    filterData: 'Data',
    filterText: 'Text',
    library: 'Library',
    libraryEmpty: 'No documents match your filter.',
    interfaceLanguage: 'Menu Language',
    signIn: 'Sign In',
    signInSync: 'Sign in to sync library',
    signedIn: 'Signed in',
    syncingLibrary: 'Syncing library...',
    signOut: 'Sign out',
    uploadFile: 'Upload File',
    switchToDark: 'Switch to dark mode',
    switchToLight: 'Switch to light mode',
    openLibrary: 'Open document library',
    closeLibrary: 'Close library sidebar',
  },
  hi: {
    navNewAnalysis: 'नया विश्लेषण',
    navAiChat: 'AI चैट',
    navWebResearch: 'वेब शोध',
    navLiveVoice: 'लाइव वॉइस',
    navReadAloud: 'रीड अलाउड स्टूडियो',
    navHistory: 'इतिहास',
    filterPlaceholder: 'नाम या भाषा से खोजें',
    filterAll: 'सभी',
    filterDocs: 'दस्तावेज़',
    filterData: 'डेटा',
    filterText: 'टेक्स्ट',
    library: 'लाइब्रेरी',
    libraryEmpty: 'कोई दस्तावेज़ फ़िल्टर से मेल नहीं खाता।',
    interfaceLanguage: 'मेनू भाषा',
    signIn: 'साइन इन',
    signInSync: 'लाइब्रेरी सिंक करने के लिए साइन इन करें',
    signedIn: 'साइन इन है',
    syncingLibrary: 'सिंक हो रहा है...',
    signOut: 'साइन आउट',
    uploadFile: 'फ़ाइल अपलोड करें',
    switchToDark: 'डार्क मोड चालू करें',
    switchToLight: 'लाइट मोड चालू करें',
    openLibrary: 'लाइब्रेरी खोलें',
    closeLibrary: 'लाइब्रेरी बंद करें',
  },
  es: {
    navNewAnalysis: 'Nuevo Análisis',
    navAiChat: 'Chat IA',
    navWebResearch: 'Investigación Web',
    navLiveVoice: 'Voz en Vivo',
    navReadAloud: 'Lectura en Voz Alta',
    navHistory: 'Historial',
    filterPlaceholder: 'Filtrar por nombre o idioma',
    filterAll: 'Todo',
    filterDocs: 'Docs',
    filterData: 'Datos',
    filterText: 'Texto',
    library: 'Biblioteca',
    libraryEmpty: 'Ningún documento coincide con el filtro.',
    interfaceLanguage: 'Idioma del Menú',
    signIn: 'Iniciar sesión',
    signInSync: 'Inicia sesión para sincronizar',
    signedIn: 'Conectado',
    syncingLibrary: 'Sincronizando...',
    signOut: 'Cerrar sesión',
    uploadFile: 'Subir Archivo',
    switchToDark: 'Activar modo oscuro',
    switchToLight: 'Activar modo claro',
    openLibrary: 'Abrir biblioteca',
    closeLibrary: 'Cerrar biblioteca',
  },
  fr: {
    navNewAnalysis: 'Nouvelle Analyse',
    navAiChat: 'Chat IA',
    navWebResearch: 'Recherche Web',
    navLiveVoice: 'Voix en Direct',
    navReadAloud: 'Lecture Audio',
    navHistory: 'Historique',
    filterPlaceholder: 'Filtrer par nom ou langue',
    filterAll: 'Tous',
    filterDocs: 'Docs',
    filterData: 'Données',
    filterText: 'Texte',
    library: 'Bibliothèque',
    libraryEmpty: 'Aucun document ne correspond au filtre.',
    interfaceLanguage: 'Langue du Menu',
    signIn: 'Connexion',
    signInSync: 'Connectez-vous pour synchroniser',
    signedIn: 'Connecté',
    syncingLibrary: 'Synchronisation...',
    signOut: 'Déconnexion',
    uploadFile: 'Importer',
    switchToDark: 'Passer en mode sombre',
    switchToLight: 'Passer en mode clair',
    openLibrary: 'Ouvrir la bibliothèque',
    closeLibrary: 'Fermer la bibliothèque',
  },
  de: {
    navNewAnalysis: 'Neue Analyse',
    navAiChat: 'KI-Chat',
    navWebResearch: 'Web-Recherche',
    navLiveVoice: 'Live-Stimme',
    navReadAloud: 'Vorlesestudio',
    navHistory: 'Verlauf',
    filterPlaceholder: 'Nach Name oder Sprache filtern',
    filterAll: 'Alle',
    filterDocs: 'Doks',
    filterData: 'Daten',
    filterText: 'Text',
    library: 'Bibliothek',
    libraryEmpty: 'Keine Dokumente passen zum Filter.',
    interfaceLanguage: 'Menüsprache',
    signIn: 'Anmelden',
    signInSync: 'Zum Synchronisieren anmelden',
    signedIn: 'Angemeldet',
    syncingLibrary: 'Synchronisiere...',
    signOut: 'Abmelden',
    uploadFile: 'Datei hochladen',
    switchToDark: 'Dunkelmodus aktivieren',
    switchToLight: 'Hellmodus aktivieren',
    openLibrary: 'Bibliothek öffnen',
    closeLibrary: 'Bibliothek schließen',
  },
  ja: {
    navNewAnalysis: '新規分析',
    navAiChat: 'AIチャット',
    navWebResearch: 'Webリサーチ',
    navLiveVoice: 'ライブ音声',
    navReadAloud: '読み上げスタジオ',
    navHistory: '履歴',
    filterPlaceholder: '名前または言語で絞り込み',
    filterAll: 'すべて',
    filterDocs: '文書',
    filterData: 'データ',
    filterText: 'テキスト',
    library: 'ライブラリ',
    libraryEmpty: '一致する文書がありません。',
    interfaceLanguage: 'メニュー言語',
    signIn: 'ログイン',
    signInSync: 'ログインして同期',
    signedIn: 'ログイン中',
    syncingLibrary: '同期中...',
    signOut: 'ログアウト',
    uploadFile: 'ファイルをアップロード',
    switchToDark: 'ダークモードに切替',
    switchToLight: 'ライトモードに切替',
    openLibrary: 'ライブラリを開く',
    closeLibrary: 'ライブラリを閉じる',
  },
  zh: {
    navNewAnalysis: '新建分析',
    navAiChat: 'AI 对话',
    navWebResearch: '网络研究',
    navLiveVoice: '实时语音',
    navReadAloud: '朗读工作室',
    navHistory: '历史记录',
    filterPlaceholder: '按名称或语言筛选',
    filterAll: '全部',
    filterDocs: '文档',
    filterData: '数据',
    filterText: '文本',
    library: '资料库',
    libraryEmpty: '没有匹配的文档。',
    interfaceLanguage: '菜单语言',
    signIn: '登录',
    signInSync: '登录以同步资料库',
    signedIn: '已登录',
    syncingLibrary: '正在同步...',
    signOut: '退出登录',
    uploadFile: '上传文件',
    switchToDark: '切换到深色模式',
    switchToLight: '切换到浅色模式',
    openLibrary: '打开资料库',
    closeLibrary: '关闭资料库',
  },
  ar: {
    navNewAnalysis: 'تحليل جديد',
    navAiChat: 'محادثة الذكاء الاصطناعي',
    navWebResearch: 'بحث الويب',
    navLiveVoice: 'الصوت المباشر',
    navReadAloud: 'استوديو القراءة',
    navHistory: 'السجل',
    filterPlaceholder: 'تصفية حسب الاسم أو اللغة',
    filterAll: 'الكل',
    filterDocs: 'مستندات',
    filterData: 'بيانات',
    filterText: 'نص',
    library: 'المكتبة',
    libraryEmpty: 'لا توجد مستندات تطابق البحث.',
    interfaceLanguage: 'لغة القائمة',
    signIn: 'تسجيل الدخول',
    signInSync: 'سجّل الدخول لمزامنة المكتبة',
    signedIn: 'تم تسجيل الدخول',
    syncingLibrary: 'جارٍ المزامنة...',
    signOut: 'تسجيل الخروج',
    uploadFile: 'رفع ملف',
    switchToDark: 'التبديل للوضع الداكن',
    switchToLight: 'التبديل للوضع الفاتح',
    openLibrary: 'فتح المكتبة',
    closeLibrary: 'إغلاق المكتبة',
  },
  pt: {
    navNewAnalysis: 'Nova Análise',
    navAiChat: 'Chat IA',
    navWebResearch: 'Pesquisa Web',
    navLiveVoice: 'Voz ao Vivo',
    navReadAloud: 'Leitura em Voz Alta',
    navHistory: 'Histórico',
    filterPlaceholder: 'Filtrar por nome ou idioma',
    filterAll: 'Todos',
    filterDocs: 'Docs',
    filterData: 'Dados',
    filterText: 'Texto',
    library: 'Biblioteca',
    libraryEmpty: 'Nenhum documento corresponde ao filtro.',
    interfaceLanguage: 'Idioma do Menu',
    signIn: 'Entrar',
    signInSync: 'Entre para sincronizar',
    signedIn: 'Conectado',
    syncingLibrary: 'Sincronizando...',
    signOut: 'Sair',
    uploadFile: 'Enviar Arquivo',
    switchToDark: 'Ativar modo escuro',
    switchToLight: 'Ativar modo claro',
    openLibrary: 'Abrir biblioteca',
    closeLibrary: 'Fechar biblioteca',
  },
};

export function isValidUiLanguage(code: string): code is UiLanguageCode {
  return Object.prototype.hasOwnProperty.call(UI_STRINGS, code);
}

export function getUiStrings(code: UiLanguageCode | string): UiNavigationStrings {
  return isValidUiLanguage(code) ? UI_STRINGS[code] : UI_STRINGS.en;
}

export function getUiDirection(code: UiLanguageCode | string): 'ltr' | 'rtl' {
  const match = UI_LANGUAGE_OPTIONS.find((item) => item.code === code);
  return match?.direction || 'ltr';
}
