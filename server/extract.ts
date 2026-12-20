import JSZip from 'jszip';
import mammoth from 'mammoth';
import { getFileExtension } from '../src/utils/fileTypes';

const MAX_TEXT_LENGTH = 120_000;
const MAX_ZIP_ENTRIES = 400;
const MAX_ZIP_UNCOMPRESSED_BYTES = 24 * 1024 * 1024;

export type ExtractedPayload =
  | { kind: 'text'; text: string; warnings: string[] }
  | { kind: 'multimodal'; multimodalType: 'document' | 'image' | 'audio' | 'video'; mimeType: string; dataBase64: string; warnings: string[] };

const GEMINI_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const GEMINI_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/flac',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/webm',
  'audio/aac',
]);

const GEMINI_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

function normalizeMime(ext: string, providedMime: string): string {
  const mime = (providedMime || '').toLowerCase().split(';')[0].trim();
  if (mime && mime !== 'application/octet-stream') {
    if (mime === 'audio/mp3') return 'audio/mp3';
    if (mime === 'audio/mpeg' && ext === 'mp3') return 'audio/mp3';
    if (mime === 'audio/x-wav') return 'audio/wav';
    if (mime === 'audio/x-m4a') return 'audio/m4a';
    return mime;
  }

  const byExt: Record<string, string> = {
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    mp3: 'audio/mp3',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    flac: 'audio/flac',
    m4a: 'audio/m4a',
    aac: 'audio/aac',
    mp4: 'video/mp4',
    mov: 'video/quicktime',
    webm: 'video/webm',
  };
  return byExt[ext] || mime || 'application/octet-stream';
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function stripXmlTags(xml: string): string {
  const withBreaks = xml
    .replace(/<\/(p|div|h[1-6]|li|tr|br|text:p|text:h|a:p|w:p)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(td|th|c|table:table-cell)>/gi, '\t');
  const stripped = withBreaks.replace(/<[^>]+>/g, '');
  return decodeXmlEntities(stripped)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function decodeTextBuffer(buffer: Buffer): string {
  // Handle UTF-16 LE/BE BOMs cleanly for Windows/multilingual text exports
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.subarray(2).toString('utf16le');
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    const swapped = Buffer.allocUnsafe(buffer.length - 2);
    for (let i = 2; i + 1 < buffer.length; i += 2) {
      swapped[i - 2] = buffer[i + 1];
      swapped[i - 1] = buffer[i];
    }
    return swapped.toString('utf16le');
  }
  // Strip UTF-8 BOM if present
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.subarray(3).toString('utf8');
  }
  return buffer.toString('utf8');
}

function looksBinary(buffer: Buffer): boolean {
  const sampleSize = Math.min(buffer.length, 4096);
  if (sampleSize === 0) return false;
  let nullBytes = 0;
  let controlBytes = 0;
  for (let i = 0; i < sampleSize; i += 1) {
    const byte = buffer[i];
    if (byte === 0) nullBytes += 1;
    else if (byte < 0x09 || (byte > 0x0d && byte < 0x20)) controlBytes += 1;
  }
  return nullBytes > sampleSize * 0.02 || controlBytes > sampleSize * 0.08;
}

function extractPrintableStrings(buffer: Buffer): string {
  // Safe fallback for legacy binary formats (.doc, custom archives, unknown binaries)
  const asciiMatches = buffer.toString('latin1').match(/[\x20-\x7e]{6,}/g) ?? [];
  const filtered = asciiMatches
    .map((s) => s.trim())
    .filter((s) => s.length >= 6 && !/^[A-Za-z0-9+/=]{28,}$/.test(s));
  return filtered.slice(0, 600).join('\n').slice(0, MAX_TEXT_LENGTH);
}

async function readZipEntriesSafely(buffer: Buffer): Promise<Array<{ name: string; content: string }>> {
  const zip = await JSZip.loadAsync(buffer);
  const entries = Object.values(zip.files).filter((f) => !f.dir);
  if (entries.length > MAX_ZIP_ENTRIES) {
    throw new Error(`Archive contains too many entries (${entries.length}). Please upload a smaller file.`);
  }

  let totalBytes = 0;
  const results: Array<{ name: string; content: string }> = [];

  for (const entry of entries) {
    if (!/\.(xml|xhtml|html|htm|txt|md|json|csv|opf)$/i.test(entry.name)) continue;
    const data = await entry.async('nodebuffer');
    totalBytes += data.length;
    if (totalBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
      throw new Error('Archive expands beyond the safe size limit (24 MB).');
    }
    results.push({ name: entry.name, content: decodeTextBuffer(data) });
  }

  return results;
}

function extractXlsxText(entries: Array<{ name: string; content: string }>): string {
  const sharedStringsFile = entries.find((e) => e.name === 'xl/sharedStrings.xml');
  const sharedStrings: string[] = [];
  if (sharedStringsFile) {
    const siMatches = sharedStringsFile.content.match(/<si\b[^>]*>[\s\S]*?<\/si>/gi) ?? [];
    for (const si of siMatches) {
      const tMatches = si.match(/<t\b[^>]*>([\s\S]*?)<\/t>/gi) ?? [];
      const combined = tMatches.map((t) => stripXmlTags(t)).join('');
      sharedStrings.push(combined);
    }
  }

  const sheets = entries
    .filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const out: string[] = [];
  for (const sheet of sheets.slice(0, 12)) {
    const rows = sheet.content.match(/<row\b[^>]*>[\s\S]*?<\/row>/gi) ?? [];
    const lines: string[] = [];
    for (const row of rows.slice(0, 500)) {
      const cells = row.match(/<c\b[^>]*>[\s\S]*?<\/c>/gi) ?? [];
      const values: string[] = [];
      for (const cell of cells) {
        const isShared = /\bt="s"/.test(cell);
        const inlineStr = cell.match(/<is>([\s\S]*?)<\/is>/i);
        const vMatch = cell.match(/<v\b[^>]*>([\s\S]*?)<\/v>/i);
        if (inlineStr) {
          values.push(stripXmlTags(inlineStr[1]).replace(/\s+/g, ' ').trim());
        } else if (vMatch) {
          const raw = decodeXmlEntities(vMatch[1].trim());
          if (isShared) {
            const idx = Number(raw);
            values.push(Number.isFinite(idx) ? (sharedStrings[idx] ?? raw) : raw);
          } else {
            values.push(raw);
          }
        }
      }
      if (values.some(Boolean)) {
        lines.push(values.join(' | '));
      }
    }
    if (lines.length) {
      const sheetLabel = sheet.name.replace(/^xl\/worksheets\//i, '').replace(/\.xml$/i, '');
      out.push(`[${sheetLabel}]\n${lines.join('\n')}`);
    }
  }

  return out.join('\n\n').slice(0, MAX_TEXT_LENGTH);
}

function extractPptxText(entries: Array<{ name: string; content: string }>): string {
  const slides = entries
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/i.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const out: string[] = [];
  for (const slide of slides.slice(0, 100)) {
    const numMatch = slide.name.match(/slide(\d+)\.xml/i);
    const label = numMatch ? `Slide ${numMatch[1]}` : slide.name;
    const text = stripXmlTags(slide.content);
    if (text) out.push(`[${label}]\n${text}`);
  }
  return out.join('\n\n').slice(0, MAX_TEXT_LENGTH);
}

export async function extractDocumentPayload(
  buffer: Buffer,
  fileName: string,
  providedMime: string
): Promise<ExtractedPayload> {
  const ext = getFileExtension(fileName);
  const mime = normalizeMime(ext, providedMime);
  const warnings: string[] = [];

  // Native multimodal PDF
  if (ext === 'pdf' || mime === 'application/pdf') {
    return {
      kind: 'multimodal',
      multimodalType: 'document',
      mimeType: 'application/pdf',
      dataBase64: buffer.toString('base64'),
      warnings,
    };
  }

  // Native multimodal Images (SVG is text XML so handle separately below)
  if (GEMINI_IMAGE_MIMES.has(mime)) {
    return {
      kind: 'multimodal',
      multimodalType: 'image',
      mimeType: mime,
      dataBase64: buffer.toString('base64'),
      warnings,
    };
  }

  // Audio files (sent to Gemini Transcribe v1beta in server.ts)
  if (GEMINI_AUDIO_MIMES.has(mime) || ['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac', 'opus'].includes(ext)) {
    const resolvedMime = GEMINI_AUDIO_MIMES.has(mime) ? mime : 'audio/mp3';
    return {
      kind: 'multimodal',
      multimodalType: 'audio',
      mimeType: resolvedMime,
      dataBase64: buffer.toString('base64'),
      warnings,
    };
  }

  // Video files
  if (GEMINI_VIDEO_MIMES.has(mime)) {
    return {
      kind: 'multimodal',
      multimodalType: 'video',
      mimeType: mime,
      dataBase64: buffer.toString('base64'),
      warnings,
    };
  }

  // DOCX extraction via mammoth
  if (ext === 'docx' || mime.includes('wordprocessingml.document')) {
    const result = await mammoth.extractRawText({ buffer });
    const text = result.value.trim();
    if (!text) {
      warnings.push('No readable text was found inside this DOCX file.');
    }
    return { kind: 'text', text: text.slice(0, MAX_TEXT_LENGTH), warnings };
  }

  // PPTX / XLSX / ODT / ODS / ODP / EPUB archive-based extraction
  if (['pptx', 'xlsx', 'odt', 'ods', 'odp', 'epub', 'zip'].includes(ext)) {
    const entries = await readZipEntriesSafely(buffer);
    let text = '';
    if (ext === 'xlsx') {
      text = extractXlsxText(entries);
    } else if (ext === 'pptx') {
      text = extractPptxText(entries);
    } else if (ext === 'odt' || ext === 'ods' || ext === 'odp') {
      const contentXml = entries.find((e) => e.name === 'content.xml');
      text = contentXml ? stripXmlTags(contentXml.content) : '';
    } else if (ext === 'epub') {
      const pages = entries
        .filter((e) => /\.(xhtml|html|htm)$/i.test(e.name))
        .sort((a, b) => a.name.localeCompare(b.name));
      text = pages.map((p) => stripXmlTags(p.content)).filter(Boolean).join('\n\n');
    } else {
      // Generic zip archive containing text documents
      warnings.push('Extracted readable text entries from this archive.');
      text = entries
        .slice(0, 25)
        .map((e) => `[${e.name}]\n${/\.(xml|html|htm|xhtml)$/i.test(e.name) ? stripXmlTags(e.content) : e.content}`)
        .join('\n\n');
    }
    text = text.trim().slice(0, MAX_TEXT_LENGTH);
    if (!text) {
      warnings.push(`Limited readable text could be extracted from .${ext || 'archive'}.`);
    }
    return { kind: 'text', text, warnings };
  }

  // RTF lightweight cleanup
  if (ext === 'rtf' || mime === 'application/rtf' || mime === 'text/rtf') {
    const raw = buffer.toString('latin1');
    const cleaned = raw
      .replace(/\\par[d]?/g, '\n')
      .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\\[a-z]+-?\d*\s?/gi, '')
      .replace(/[{}]/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return { kind: 'text', text: cleaned.slice(0, MAX_TEXT_LENGTH), warnings };
  }

  // HTML / XML / SVG markup files
  if (['html', 'htm', 'xml', 'svg'].includes(ext) || mime === 'text/html' || mime === 'image/svg+xml') {
    const raw = decodeTextBuffer(buffer);
    const stripped = raw
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
    const text = stripXmlTags(stripped);
    return { kind: 'text', text: text.slice(0, MAX_TEXT_LENGTH), warnings };
  }

  // Universal plain-text / code / CSV / JSON / YAML / Markdown / SRT / VTT
  if (!looksBinary(buffer)) {
    const text = decodeTextBuffer(buffer).trim();
    return { kind: 'text', text: text.slice(0, MAX_TEXT_LENGTH), warnings };
  }

  // Fallback for unknown binary files or legacy binary formats (.doc, .xls, etc.)
  const recovered = extractPrintableStrings(buffer);
  warnings.push(
    `This file format (.${ext || 'binary'}) is binary; LinguaRead extracted recoverable text strings for best-effort analysis.`
  );
  return { kind: 'text', text: recovered, warnings };
}
