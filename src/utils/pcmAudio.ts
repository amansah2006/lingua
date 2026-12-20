/**
 * Pure PCM audio conversion and downsampling utilities for 16kHz Live API input
 * and 24kHz Live API output playback.
 */

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(base64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/**
 * Downsample Float32 audio buffer to target sample rate using linear box averaging.
 */
export function downsampleBuffer(
  buffer: Float32Array,
  inputSampleRate: number,
  targetSampleRate: number
): Float32Array {
  if (inputSampleRate <= 0 || targetSampleRate <= 0 || buffer.length === 0) {
    return new Float32Array(0);
  }
  if (inputSampleRate === targetSampleRate) {
    return buffer;
  }
  const ratio = inputSampleRate / targetSampleRate;
  const outputLength = Math.max(1, Math.round(buffer.length / ratio));
  const result = new Float32Array(outputLength);

  let offsetBuffer = 0;
  for (let i = 0; i < outputLength; i += 1) {
    const nextOffsetBuffer = Math.min(buffer.length, Math.round((i + 1) * ratio));
    let accum = 0;
    let count = 0;
    for (let j = offsetBuffer; j < nextOffsetBuffer; j += 1) {
      accum += buffer[j];
      count += 1;
    }
    result[i] = count > 0 ? accum / count : buffer[Math.min(offsetBuffer, buffer.length - 1)];
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

/**
 * Encode Float32 mono samples [-1, 1] into little-endian 16-bit PCM base64 string.
 */
export function float32ToInt16Base64(samples: Float32Array): string {
  const byteLength = samples.length * 2;
  const buffer = new ArrayBuffer(byteLength);
  const view = new DataView(buffer);

  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(i * 2, int16, true);
  }

  return bytesToBase64(new Uint8Array(buffer));
}

/**
 * Decode little-endian 16-bit PCM base64 string into Float32 mono samples [-1, 1].
 */
export function base64Int16ToFloat32(base64: string): Float32Array {
  if (!base64) return new Float32Array(0);
  const bytes = base64ToBytes(base64);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  if (sampleCount === 0) return new Float32Array(0);

  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const output = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    output[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return output;
}

/**
 * Allow only http/https citation links so rendered markdown/citation cards are safe.
 */
export function isSafeHttpUrl(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Deduplicate web citation sources by normalized URL while keeping first title.
 */
export function dedupeCitations(
  sources: Array<{ url: string; title?: string }>
): Array<{ url: string; title: string }> {
  const seen = new Set<string>();
  const out: Array<{ url: string; title: string }> = [];

  for (const item of sources) {
    const url = (item?.url || '').trim();
    if (!isSafeHttpUrl(url)) continue;
    const key = url.replace(/#.*$/, '');
    if (seen.has(key)) continue;
    seen.add(key);

    let fallbackTitle = url;
    try {
      fallbackTitle = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      fallbackTitle = url;
    }

    out.push({
      url,
      title: (item.title || '').trim() || fallbackTitle,
    });
  }
  return out;
}
