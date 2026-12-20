import type { SavedDocument } from '../types/document';
import { computeTextStats } from '../utils/fileTypes';

function buildSample(
  id: string,
  fileName: string,
  fileSize: number,
  mimeType: string,
  category: SavedDocument['category'],
  analysis: SavedDocument['analysis'],
  translations: SavedDocument['translations'] = {}
): SavedDocument {
  const stats = computeTextStats(analysis.extractedText);
  return {
    id,
    fileName,
    fileSize,
    mimeType,
    category,
    uploadedAt: '2026-12-18T09:30:00.000Z',
    analysis,
    translations,
    qaHistory: [],
    wordCount: stats.wordCount,
    charCount: stats.charCount,
    readingTimeMinutes: stats.readingTimeMinutes,
    isSample: true,
  };
}

export const SAMPLE_DOCUMENTS: SavedDocument[] = [
  buildSample(
    'sample-ja-urban',
    'tokyo_green_transit_2027.pdf',
    184320,
    'application/pdf',
    'document',
    {
      detectedLanguage: 'Japanese',
      languageCode: 'ja',
      script: 'Kanji / Hiragana / Katakana',
      direction: 'ltr',
      documentType: 'Policy Brief',
      title: '東京湾岸エリア次世代グリーン交通計画 (2027)',
      summary:
        'This municipal policy brief outlines Tokyo Bay Area’s 2027 zero-emission transit initiative. It pairs autonomous electric shuttle loops with upgraded battery-powered water taxis to cut weekday commuter emissions by 34% while connecting four underserved waterfront districts to central rail hubs.',
      keyTakeaways: [
        'Deploys 42 electric autonomous shuttle buses across Toyosu, Ariake, and Odaiba corridors by Q3 2027.',
        'Introduces unified IC-card fare transfers between rail lines, water taxis, and shared e-bikes.',
        'Targets a 34% reduction in localized CO₂ emissions compared to the 2024 baseline.',
        'Establishes shaded solar bus shelters with multilingual audio arrival guidance.',
      ],
      tone: 'Formal, civic planning',
      complexity: 'Intermediate-Advanced',
      topics: ['Urban Transit', 'Decarbonization', 'Accessibility', 'Smart Mobility'],
      entities: [
        { term: '豊洲・有明回廊 (Toyosu–Ariake Corridor)', category: 'Location', context: 'Primary launch zone for autonomous shuttles' },
        { term: '2027年第3四半期 (Q3 2027)', category: 'Date', context: 'Scheduled full fleet rollout deadline' },
        { term: '統一IC運賃 (Unified IC Fare)', category: 'Policy', context: 'Seamless cross-modal commuter payment' },
      ],
      extractedText:
        '東京都湾岸地域における次世代グリーン交通計画は、2027年度までに通勤時の炭素排出量を34%削減することを目指しています。\n\n第一段階として、豊洲・有明・お台場を結ぶルートに42台の電動自動運転シャトルバスを導入します。これにより、主要鉄道駅から離れた沿岸住宅地区へのアクセスが大幅に改善されます。\n\nまた、電動水上タクシーやシェア電動自転車と共通のICカード運賃制度を整備し、乗り継ぎ時の利便性を高めます。すべての停留所には太陽光発電を備えた日除け屋根を設置し、日本語・英語・中国語・韓国語による音声案内システムを標準装備します。',
      actionItems: [
        'Approve final route safety audits for the Toyosu waterfront loop by March 2027.',
        'Complete multilingual voice announcement testing at all 18 solar shelter stops.',
        'Publish quarterly commuter ridership and emissions reductions data online.',
      ],
    },
    {
      en: {
        targetLanguage: 'English',
        targetCode: 'en',
        direction: 'ltr',
        summary:
          'This municipal policy brief outlines Tokyo Bay Area’s 2027 zero-emission transit initiative targeting a 34% drop in commuter emissions.',
        translatedText:
          'The next-generation green transit plan for the Tokyo Bay Area aims to reduce commuter carbon emissions by 34% by fiscal year 2027.\n\nIn the first phase, 42 electric autonomous shuttle buses will be introduced along routes connecting Toyosu, Ariake, and Odaiba. This will significantly improve access for waterfront residential neighborhoods located farther from major rail stations.\n\nAdditionally, a unified IC card fare system will be established across electric water taxis and shared e-bikes to streamline transfers. All stops will feature solar-powered shaded canopies equipped with multilingual audio guidance in Japanese, English, Chinese, and Korean.',
        updatedAt: '2026-12-18T09:35:00.000Z',
      },
    }
  ),
  buildSample(
    'sample-ar-heritage',
    'andalusia_library_notes.docx',
    92160,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'document',
    {
      detectedLanguage: 'Arabic',
      languageCode: 'ar',
      script: 'Arabic (RTL)',
      direction: 'rtl',
      documentType: 'Cultural Archive Essay',
      title: 'مخطوطات الترجمة في قرطبة وطليطلة',
      summary:
        'A concise historical essay reflecting on how translation workshops in medieval Córdoba and Toledo preserved Greek, Persian, and Sanskrit scientific works and bridged scholars across cultures, laying foundations for astronomy, optics, and medicine.',
      keyTakeaways: [
        'Highlights collaborative translation circles uniting Arabic, Latin, and Hebrew scholars.',
        'Explains why annotated glossaries were critical to accurate cross-lingual science transfer.',
        'Draws a parallel between historical manuscript preservation and modern digital archives.',
      ],
      tone: 'Reflective, scholarly',
      complexity: 'Intermediate',
      topics: ['History of Science', 'Translation', 'Cultural Heritage', 'Archives'],
      entities: [
        { term: 'قرطبة (Córdoba)', category: 'City', context: 'Major library and manuscript center' },
        { term: 'طليطلة (Toledo)', category: 'City', context: 'Hub for multilingual translation workshops' },
      ],
      extractedText:
        'شهدت مدينتا قرطبة وطليطلة حركة ترجمة فريدة جمعت علماء من ثقافات ولغات متعددة حول طاولة واحدة.\n\nلم تكن الترجمة مجرد نقل حرفي للكلمات، بل كانت عملية معرفية دقيقة تشمل الشرح والمقارنة وتدوين المصطلحات العلمية في هوامش المخطوطات. وبفضل هذا التعاون، انتقلت علوم الفلك والبصريات والطب عبر الأجيال.\n\nواليوم، تتيح لنا التقنيات الرقمية الحديثة فرصة مشابهة للحفاظ على الوثائق المتعددة اللغات، وجعل قراءتها والاستماع إليها متاحين لكل باحث وقارئ في أي مكان.',
      actionItems: [
        'Digitize remaining marginalia glossaries with searchable bilingual indexing.',
        'Prepare an audio-guided exhibition script in Arabic, Spanish, and English.',
      ],
    }
  ),
  buildSample(
    'sample-es-contract',
    'acuerdo_servicios_2027.txt',
    48120,
    'text/plain',
    'text',
    {
      detectedLanguage: 'Spanish',
      languageCode: 'es',
      script: 'Latin',
      direction: 'ltr',
      documentType: 'Service Agreement Summary',
      title: 'Acuerdo Marco de Consultoría Ambiental — NorteSolar',
      summary:
        'A 12-month consulting agreement between NorteSolar Energía and Consultora Verde Ibérica covering solar microgrid audits, monthly reporting milestones, and a 30-day written termination notice clause.',
      keyTakeaways: [
        'Initial contract term runs 12 months with automatic evaluation at month 10.',
        'Deliverables require quarterly technical audits in Spanish and English.',
        'Payment terms specify Net 30 days after invoice verification.',
        'Either party may terminate with 30 days prior written notice.',
      ],
      tone: 'Legal, structured',
      complexity: 'Moderate',
      topics: ['Energy Consulting', 'Commercial Terms', 'Compliance', 'Renewables'],
      entities: [
        { term: 'NorteSolar Energía', category: 'Organization', context: 'Client contracting audit services' },
        { term: 'Consultora Verde Ibérica', category: 'Organization', context: 'Environmental consulting vendor' },
        { term: '30 días', category: 'Term', context: 'Net payment and notice period' },
      ],
      extractedText:
        'El presente acuerdo establece los términos de colaboración entre NorteSolar Energía y Consultora Verde Ibérica durante un periodo inicial de doce meses.\n\nEl consultor realizará auditorías trimestrales de eficiencia energética en las plantas fotovoltaicas del norte y entregará informes ejecutivos en español e inglés. Las facturas serán liquidadas en un plazo de treinta días naturales tras la recepción y validación del entregable correspondiente.\n\nCualquiera de las partes podrá rescindir el contrato mediante notificación escrita con al menos treinta días de antelación, respetando el pago de los servicios ya completados.',
      actionItems: [
        'Schedule the Q1 solar microgrid site inspection within 14 business days.',
        'Confirm bilingual deliverable templates with legal and engineering teams.',
      ],
    }
  ),
  buildSample(
    'sample-en-release',
    'q4_product_localization_metrics.csv',
    12640,
    'text/csv',
    'spreadsheet',
    {
      detectedLanguage: 'English',
      languageCode: 'en',
      script: 'Latin',
      direction: 'ltr',
      documentType: 'Tabular Dataset',
      title: 'Q4 Product Localization & Reader Engagement',
      summary:
        'Quarterly adoption snapshot tracking document analysis and audio playback engagement across five regional markets. Japanese and Spanish show the highest audio listen-through rates, while Hindi and Arabic recorded the fastest quarter-over-quarter growth.',
      keyTakeaways: [
        'Audio summary playback accounts for 62% of mobile reading sessions.',
        'Hindi document uploads grew 48% quarter-over-quarter after script detection upgrades.',
        'Japanese readers average the highest completion rate on translated policy PDFs (81%).',
      ],
      tone: 'Analytical, concise',
      complexity: 'Accessible',
      topics: ['Localization', 'Engagement', 'Audio Accessibility', 'Growth'],
      entities: [
        { term: 'Japanese (ja)', category: 'Locale', context: '81% completion rate on translated PDFs' },
        { term: 'Hindi (hi)', category: 'Locale', context: '+48% QoQ upload growth' },
      ],
      extractedText:
        'Region,Primary Language,Uploads (Q4),Listen-Through Rate,Avg Session (min),QoQ Growth\nEast Asia,Japanese,4280,81%,6.4,+29%\nLatin America,Spanish,5190,74%,5.8,+33%\nSouth Asia,Hindi,3640,68%,6.1,+48%\nMENA,Arabic,2410,72%,5.5,+41%\nWestern Europe,French,2890,66%,4.9,+18%',
      actionItems: [
        'Expand study-pace pronunciation voices for Hindi and Arabic technical glossaries.',
        'Add batch folder summary export for teams analyzing regional CSV reports.',
      ],
    }
  ),
];
