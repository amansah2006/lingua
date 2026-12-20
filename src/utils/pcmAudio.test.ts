import assert from 'node:assert/strict';
import test from 'node:test';
import {
  base64Int16ToFloat32,
  dedupeCitations,
  downsampleBuffer,
  float32ToInt16Base64,
  isSafeHttpUrl,
} from './pcmAudio.ts';

test('float32ToInt16Base64 and base64Int16ToFloat32 round-trip within quantization tolerance', () => {
  const input = new Float32Array([-1, -0.5, 0, 0.5, 1]);
  const encoded = float32ToInt16Base64(input);
  const decoded = base64Int16ToFloat32(encoded);

  assert.equal(decoded.length, input.length);
  for (let i = 0; i < input.length; i += 1) {
    assert.ok(Math.abs(decoded[i] - input[i]) < 0.001, `Mismatch at ${i}: ${decoded[i]} vs ${input[i]}`);
  }
});

test('float32ToInt16Base64 clamps out-of-range samples safely', () => {
  const encoded = float32ToInt16Base64(new Float32Array([-2.5, 3.7]));
  const decoded = base64Int16ToFloat32(encoded);
  assert.ok(decoded[0] >= -1 && decoded[0] <= -0.999);
  assert.ok(decoded[1] <= 1 && decoded[1] >= 0.999);
});

test('downsampleBuffer reduces 48kHz buffer to 16kHz preserving average level', () => {
  const src = new Float32Array(480);
  src.fill(0.25);
  const out = downsampleBuffer(src, 48000, 16000);
  assert.equal(out.length, 160);
  assert.ok(Math.abs(out[0] - 0.25) < 1e-6);
  assert.ok(Math.abs(out[159] - 0.25) < 1e-6);
});

test('downsampleBuffer returns same samples when rates match', () => {
  const src = new Float32Array([0.1, -0.2, 0.3]);
  const out = downsampleBuffer(src, 16000, 16000);
  assert.equal(out, src);
});

test('isSafeHttpUrl rejects javascript and data URLs', () => {
  assert.equal(isSafeHttpUrl('https://example.com/article'), true);
  assert.equal(isSafeHttpUrl('http://example.org'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpUrl(''), false);
});

test('dedupeCitations filters unsafe links and deduplicates hash variants', () => {
  const result = dedupeCitations([
    { url: 'https://www.example.com/report#intro', title: 'Example Report' },
    { url: 'https://www.example.com/report#summary', title: 'Duplicate' },
    { url: 'javascript:void(0)', title: 'Bad Link' },
    { url: 'https://research.org/paper' },
  ]);
  assert.equal(result.length, 2);
  assert.equal(result[0].title, 'Example Report');
  assert.equal(result[1].title, 'research.org');
});
