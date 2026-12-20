import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { getFileExtension, sanitizeFileName } from '../src/utils/fileTypes';
import {
  extractWebScrapeData,
  isBlockedIpAddress,
  normalizeWebsiteUrl,
  type WebScrapeOptions,
} from '../src/utils/urlSecurity';
import type { WebScrapeData } from '../src/types/document';
import { extractDocumentPayload, type ExtractedPayload } from './extract';

const MAX_REDIRECTS = 3;
const MAX_FETCH_BYTES = 5 * 1024 * 1024; // 5 MB safety limit
const FETCH_TIMEOUT_MS = 12_000;

export interface FetchedUrlResult {
  finalUrl: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  titleHint: string;
  payload: ExtractedPayload;
  webScrape?: WebScrapeData;
}

async function assertHostnameIsPublic(hostname: string): Promise<void> {
  const unbracketed = hostname.replace(/^\[|\]$/g, '');
  if (isIP(unbracketed) !== 0) {
    if (isBlockedIpAddress(unbracketed)) {
      throw new Error('This link points to a private or restricted network address.');
    }
    return;
  }

  let results;
  try {
    results = await lookup(unbracketed, { all: true, verbatim: true });
  } catch {
    throw new Error('Could not resolve that website domain name. Please check the URL.');
  }
  if (!results || results.length === 0) {
    throw new Error('Could not resolve the website domain name.');
  }
  for (const record of results) {
    if (isBlockedIpAddress(record.address)) {
      throw new Error('This link resolves to a private or restricted network address.');
    }
  }
}

async function readStreamWithLimit(response: Response, maxBytes: number): Promise<Buffer> {
  const declared = Number(response.headers.get('content-length') || '0');
  if (declared > maxBytes) {
    throw new Error('The linked file exceeds the 5 MB web fetch limit. Try downloading and uploading it directly.');
  }

  const reader = response.body?.getReader();
  if (!reader) {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new Error('The linked file exceeds the 5 MB web fetch limit.');
    }
    return Buffer.from(ab);
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new Error('The linked page or file exceeds the 5 MB limit.');
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}

function deriveFileNameFromUrl(url: URL, mimeType: string): string {
  const rawSegment = url.pathname.split('/').filter(Boolean).pop() || '';
  const decoded = (() => {
    try {
      return decodeURIComponent(rawSegment);
    } catch {
      return rawSegment;
    }
  })();

  if (decoded && getFileExtension(decoded)) {
    return sanitizeFileName(decoded);
  }

  const host = url.hostname.replace(/^www\./i, '');
  const slug = decoded ? `-${decoded.slice(0, 40)}` : '';
  const ext = mimeType.includes('pdf')
    ? '.pdf'
    : mimeType.includes('html')
    ? '.html'
    : mimeType.includes('json')
    ? '.json'
    : '.txt';
  return sanitizeFileName(`${host}${slug}${ext}`);
}

export async function fetchWebsiteContent(
  rawUrl: string,
  options: WebScrapeOptions = {}
): Promise<FetchedUrlResult> {
  const initial = normalizeWebsiteUrl(rawUrl);
  if (!initial.url || initial.error) {
    throw new Error(initial.error || 'Invalid website URL.');
  }

  let currentUrl = initial.url;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    await assertHostnameIsPublic(currentUrl.hostname);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'LinguaRead/1.0 (+https://linguaread.app; Document Analyzer)',
          Accept:
            'text/html,application/xhtml+xml,application/pdf,text/plain,application/json,text/csv,application/xml;q=0.9,*/*;q=0.5',
          'Accept-Language': '*',
        },
      });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        throw new Error('The website took too long to respond. Please try again or paste its text directly.');
      }
      throw new Error('Could not reach that website. Please check the link and try again.');
    } finally {
      clearTimeout(timer);
    }

    // Handle redirects manually so each hop is re-validated against SSRF rules
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error('The website returned an incomplete redirect.');
      }
      if (hop === MAX_REDIRECTS) {
        throw new Error('The website redirected too many times.');
      }
      let nextUrlStr: string;
      try {
        nextUrlStr = new URL(location, currentUrl).toString();
      } catch {
        throw new Error('The website redirected to an invalid address.');
      }
      const checked = normalizeWebsiteUrl(nextUrlStr);
      if (!checked.url || checked.error) {
        throw new Error(checked.error || 'Blocked redirect target.');
      }
      currentUrl = checked.url;
      continue;
    }

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new Error('This website blocked automated access. Try pasting the page text or uploading a saved copy.');
      }
      if (response.status === 404) {
        throw new Error('That webpage could not be found (404). Please check the URL.');
      }
      throw new Error(`The website responded with an error (${response.status}).`);
    }

    const rawContentType = (response.headers.get('content-type') || 'text/plain').toLowerCase();
    const mimeType = rawContentType.split(';')[0].trim() || 'text/plain';
    const buffer = await readStreamWithLimit(response, MAX_FETCH_BYTES);
    const fileName = deriveFileNameFromUrl(currentUrl, mimeType);

    // For HTML / XHTML webpages, extract clean readable article text + title
    if (mimeType === 'text/html' || mimeType === 'application/xhtml+xml') {
      const charsetMatch = rawContentType.match(/charset=([\w-]+)/i);
      let html: string;
      if (charsetMatch?.[1]) {
        try {
          html = new TextDecoder(charsetMatch[1]).decode(buffer);
        } catch {
          html = buffer.toString('utf8');
        }
      } else {
        html = buffer.toString('utf8');
      }
      const scraped = extractWebScrapeData(html, currentUrl.toString(), options);
      if (!scraped.text || scraped.text.length < 30) {
        throw new Error(
          'Very little readable text was found on that webpage (it may require JavaScript or login). Try pasting the text directly.'
        );
      }
      const { text, ...metaOnly } = scraped;
      return {
        finalUrl: currentUrl.toString(),
        fileName,
        fileSize: buffer.length,
        mimeType: 'text/html',
        titleHint: scraped.title || currentUrl.hostname,
        payload: {
          kind: 'text',
          text,
          warnings: [],
        },
        webScrape: metaOnly,
      };
    }

    // For direct document/data/image/PDF links, reuse our universal file extractor
    const payload = await extractDocumentPayload(buffer, fileName, mimeType);
    return {
      finalUrl: currentUrl.toString(),
      fileName,
      fileSize: buffer.length,
      mimeType,
      titleHint: fileName,
      payload,
    };
  }

  throw new Error('Could not fetch content from that website link.');
}
