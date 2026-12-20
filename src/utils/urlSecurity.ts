/**
 * Pure URL & IP validation utilities shared between browser validation and
 * server-side SSRF protection.
 */

export function normalizeWebsiteUrl(raw: string): { url: URL | null; error: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { url: null, error: 'Please enter a website URL.' };
  }

  // If user pasted a bare domain like "example.com/article", prepend https://
  const withScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed)
    ? trimmed
    : /^www\./i.test(trimmed) || /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+([/:?#]|$)/.test(trimmed)
    ? `https://${trimmed}`
    : trimmed;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { url: null, error: 'Please enter a valid web address (e.g., https://example.com).' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { url: null, error: 'Only HTTP and HTTPS website links are supported.' };
  }

  if (!parsed.hostname || parsed.hostname.length > 253) {
    return { url: null, error: 'The website hostname is invalid.' };
  }

  // Block embedded credentials in URLs
  if (parsed.username || parsed.password) {
    return { url: null, error: 'Website URLs containing credentials are not allowed.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return { url: null, error: 'Local and internal network addresses cannot be analyzed.' };
  }

  // If hostname is already a literal IP, block private/reserved ranges immediately
  if (isIpAddressLiteral(host) && isBlockedIpAddress(host)) {
    return { url: null, error: 'Private, loopback, and reserved IP addresses cannot be analyzed.' };
  }

  return { url: parsed, error: null };
}

function isIpAddressLiteral(host: string): boolean {
  const unbracketed = host.replace(/^\[|\]$/g, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(unbracketed)) return true;
  if (unbracketed.includes(':')) return true;
  return false;
}

function parseIpv4(ip: string): [number, number, number, number] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

export function isBlockedIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];

  // IPv4-mapped IPv6 (e.g., ::ffff:127.0.0.1)
  if (ip.startsWith('::ffff:')) {
    const tail = ip.slice('::ffff:'.length);
    const v4 = parseIpv4(tail);
    if (v4) return isBlockedIpv4(v4);
    // Hex form ::ffff:7f00:0001
    const hexParts = tail.split(':');
    if (hexParts.length === 2 && /^[0-9a-f]{1,4}$/.test(hexParts[0]) && /^[0-9a-f]{1,4}$/.test(hexParts[1])) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      return isBlockedIpv4([(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff]);
    }
    return true;
  }

  const ipv4 = parseIpv4(ip);
  if (ipv4) return isBlockedIpv4(ipv4);

  // IPv6 checks
  if (ip.includes(':')) {
    if (ip === '::' || ip === '::1' || ip === '0:0:0:0:0:0:0:1' || ip === '0:0:0:0:0:0:0:0') {
      return true;
    }
    const firstHextet = parseInt(ip.split(':')[0] || '0', 16);
    if (Number.isNaN(firstHextet)) return true;
    // fc00::/7 (Unique local), fe80::/10 (Link-local), ff00::/8 (Multicast)
    if ((firstHextet & 0xfe00) === 0xfc00) return true;
    if ((firstHextet & 0xffc0) === 0xfe80) return true;
    if ((firstHextet & 0xff00) === 0xff00) return true;
    return false;
  }

  // Reject unparseable host IP literals defensively
  return true;
}

function isBlockedIpv4([a, b]: [number, number, number, number]): boolean {
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 carrier-grade NAT
  if (a >= 224) return true; // multicast & reserved
  return false;
}

export function extractTitleFromHtml(html: string): string {
  const ogMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  if (ogMatch?.[1]) return decodeBasicEntities(ogMatch[1]).trim().slice(0, 200);
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch?.[1]) return decodeBasicEntities(titleMatch[1].replace(/<[^>]+>/g, '')).trim().slice(0, 200);
  return '';
}

function decodeBasicEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    });
}

/**
 * Extracts clean readable article prose from an HTML document, prioritizing
 * <article> or <main> regions and removing boilerplate/scripts.
 */
export function extractReadableTextFromHtml(html: string): { title: string; text: string } {
  const title = extractTitleFromHtml(html);

  // Pull meta description as helpful opening context if present
  const descMatch =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);
  const metaDescription = descMatch?.[1] ? decodeBasicEntities(descMatch[1]).trim() : '';

  // Remove non-content elements first
  let body = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|iframe|canvas|template|form)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');

  // Prefer <article>, then <main>, then <body>
  const articleMatch = body.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  const mainMatch = body.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const bodyMatch = body.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);

  if (articleMatch?.[1] && articleMatch[1].replace(/<[^>]+>/g, '').trim().length > 250) {
    body = articleMatch[1];
  } else if (mainMatch?.[1] && mainMatch[1].replace(/<[^>]+>/g, '').trim().length > 200) {
    body = mainMatch[1];
  } else if (bodyMatch?.[1]) {
    body = bodyMatch[1]
      .replace(/<(nav|footer|aside|header)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  }

  // Convert block boundaries to newlines
  const withBreaks = body
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|h[1-6]|li|tr|blockquote|pre)>/gi, '\n\n')
    .replace(/<\/(td|th)>/gi, '\t');

  const rawText = decodeBasicEntities(withBreaks.replace(/<[^>]+>/g, ''))
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const text =
    metaDescription && !rawText.includes(metaDescription.slice(0, 40))
      ? `${metaDescription}\n\n${rawText}`
      : rawText;

  return { title, text: text.trim().slice(0, 120_000) };
}

export interface WebScrapeOptions {
  includeLinksAndTables?: boolean;
  includeMetadataAndHeadings?: boolean;
}

function getMetaContent(html: string, names: string[]): string {
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re1 = new RegExp(
      `<meta[^>]+(?:name|property)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
      'i'
    );
    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${escaped}["']`,
      'i'
    );
    const match = html.match(re1) || html.match(re2);
    if (match?.[1]) return decodeBasicEntities(match[1]).trim();
  }
  return '';
}

function toSafeHttpUrl(rawHref: string, baseUrl: string): string | null {
  const trimmed = rawHref.trim();
  if (!trimmed || trimmed.startsWith('#') || /^(javascript|data|vbscript|mailto|tel):/i.test(trimmed)) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

function stripTagsClean(fragment: string): string {
  return decodeBasicEntities(fragment.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractWebScrapeData(
  html: string,
  baseUrl: string,
  options: WebScrapeOptions = {}
): {
  url: string;
  title: string;
  description: string;
  author: string;
  publishedDate: string;
  canonicalUrl: string;
  lang: string;
  wordCount: number;
  paragraphCount: number;
  headings: Array<{ level: number; text: string }>;
  links: Array<{ text: string; href: string; isExternal: boolean }>;
  tables: Array<{ caption: string; headers: string[]; rows: string[][] }>;
  images: Array<{ src: string; alt: string }>;
  text: string;
} {
  const includeMeta = options.includeMetadataAndHeadings !== false;
  const includeData = options.includeLinksAndTables !== false;

  const { title, text } = extractReadableTextFromHtml(html);

  let baseHost = '';
  try {
    baseHost = new URL(baseUrl).hostname.toLowerCase();
  } catch {
    baseHost = '';
  }

  const description = includeMeta
    ? getMetaContent(html, ['description', 'og:description', 'twitter:description']).slice(0, 400)
    : '';
  const author = includeMeta
    ? getMetaContent(html, ['author', 'article:author', 'twitter:creator']).slice(0, 120)
    : '';
  const publishedDate = includeMeta
    ? getMetaContent(html, ['article:published_time', 'date', 'pubdate', 'dc.date']).slice(0, 60)
    : '';
  const canonicalMatch = includeMeta
    ? html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) ||
      html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i)
    : null;
  const canonicalUrl = canonicalMatch?.[1]
    ? toSafeHttpUrl(decodeBasicEntities(canonicalMatch[1]), baseUrl) || ''
    : '';
  const langMatch = html.match(/<html[^>]+lang=["']([^"']+)["']/i);
  const lang = langMatch?.[1] ? langMatch[1].trim().slice(0, 20) : '';

  const strippedScript = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');

  // Headings outline (h1-h3)
  const headings: Array<{ level: number; text: string }> = [];
  if (includeMeta) {
    const headingRe = /<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let hm: RegExpExecArray | null;
    while ((hm = headingRe.exec(strippedScript)) && headings.length < 30) {
      const level = Number(hm[1].slice(1));
      const clean = stripTagsClean(hm[2]).slice(0, 180);
      if (clean) headings.push({ level, text: clean });
    }
  }

  // Safe HTTP/HTTPS links (deduplicated)
  const links: Array<{ text: string; href: string; isExternal: boolean }> = [];
  if (includeData) {
    const seen = new Set<string>();
    const linkRe = /<a\b[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let lm: RegExpExecArray | null;
    while ((lm = linkRe.exec(strippedScript)) && links.length < 30) {
      const safeHref = toSafeHttpUrl(decodeBasicEntities(lm[1]), baseUrl);
      if (!safeHref || seen.has(safeHref)) continue;
      seen.add(safeHref);
      const label = stripTagsClean(lm[2]).slice(0, 120) || safeHref;
      let isExternal = false;
      try {
        isExternal = Boolean(baseHost) && new URL(safeHref).hostname.toLowerCase() !== baseHost;
      } catch {
        isExternal = false;
      }
      links.push({ text: label, href: safeHref, isExternal });
    }
  }

  // HTML Tables
  const tables: Array<{ caption: string; headers: string[]; rows: string[][] }> = [];
  if (includeData) {
    const tableRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
    let tm: RegExpExecArray | null;
    while ((tm = tableRe.exec(strippedScript)) && tables.length < 5) {
      const tableHtml = tm[1];
      const capMatch = tableHtml.match(/<caption\b[^>]*>([\s\S]*?)<\/caption>/i);
      const caption = capMatch?.[1] ? stripTagsClean(capMatch[1]).slice(0, 120) : '';

      const trMatches = tableHtml.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
      let headers: string[] = [];
      const rows: string[][] = [];

      for (const tr of trMatches) {
        const thCells = Array.from(tr.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)).map((m) =>
          stripTagsClean(m[1]).slice(0, 160)
        );
        const tdCells = Array.from(tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)).map((m) =>
          stripTagsClean(m[1]).slice(0, 160)
        );

        if (headers.length === 0 && thCells.length > 0) {
          headers = thCells.slice(0, 10);
        } else if (tdCells.length > 0 && rows.length < 15) {
          rows.push(tdCells.slice(0, 10));
        } else if (thCells.length > 0 && rows.length < 15) {
          rows.push(thCells.slice(0, 10));
        }
      }

      if (headers.length > 0 || rows.length > 0) {
        tables.push({ caption, headers, rows });
      }
    }
  }

  // Images with alt text
  const images: Array<{ src: string; alt: string }> = [];
  if (includeMeta) {
    const seenImg = new Set<string>();
    const imgRe = /<img\b([^>]+)>/gi;
    let im: RegExpExecArray | null;
    while ((im = imgRe.exec(strippedScript)) && images.length < 15) {
      const attrs = im[1];
      const srcMatch = attrs.match(/\bsrc=["']([^"']+)["']/i);
      if (!srcMatch?.[1]) continue;
      const safeSrc = toSafeHttpUrl(decodeBasicEntities(srcMatch[1]), baseUrl);
      if (!safeSrc || seenImg.has(safeSrc)) continue;
      seenImg.add(safeSrc);
      const altMatch = attrs.match(/\balt=["']([^"']*)["']/i);
      const alt = altMatch?.[1] ? decodeBasicEntities(altMatch[1]).trim().slice(0, 140) : '';
      images.push({ src: safeSrc, alt });
    }
  }

  const wordCount = text ? text.split(/\s+/).filter(Boolean).length : 0;
  const paragraphCount = text ? text.split(/\n{2,}/).filter((p) => p.trim().length > 0).length : 0;

  return {
    url: baseUrl,
    title,
    description,
    author,
    publishedDate,
    canonicalUrl,
    lang,
    wordCount,
    paragraphCount,
    headings,
    links,
    tables,
    images,
    text,
  };
}
