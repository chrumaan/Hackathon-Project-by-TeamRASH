import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendLiveTranscriptChunk,
  base64Pcm16ToFloat32,
  computePcmRmsLevel,
  downsampleFloat32ToInt16Pcm,
  formatCallDuration,
  int16PcmToBase64,
} from './liveAudio.ts';

test('downsampleFloat32ToInt16Pcm downsamples 48kHz to 16kHz at 3:1 ratio', () => {
  const input = new Float32Array(480);
  for (let i = 0; i < input.length; i++) {
    input[i] = 0.5;
  }
  const pcm = downsampleFloat32ToInt16Pcm(input, 48000, 16000);
  assert.equal(pcm.length, 160);
  assert.ok(pcm[0] > 16000 && pcm[0] < 16600);
});

test('int16PcmToBase64 and base64Pcm16ToFloat32 round-trip PCM16 samples accurately', () => {
  const original = new Int16Array([0, 16384, -16384, 32767, -32768]);
  const b64 = int16PcmToBase64(original);
  const decoded = base64Pcm16ToFloat32(b64);
  assert.equal(decoded.length, original.length);
  assert.ok(Math.abs(decoded[0] - 0) < 0.001);
  assert.ok(Math.abs(decoded[1] - 0.5) < 0.001);
  assert.ok(Math.abs(decoded[2] + 0.5) < 0.001);
  assert.ok(decoded[3] > 0.99);
  assert.equal(decoded[4], -1);
});

test('computePcmRmsLevel and formatCallDuration return bounded values', () => {
  assert.equal(computePcmRmsLevel(new Float32Array([0, 0, 0, 0])), 0);
  assert.ok(computePcmRmsLevel(new Float32Array([0.5, -0.5, 0.5, -0.5])) === 100);
  assert.equal(formatCallDuration(0), '00:00');
  assert.equal(formatCallDuration(125), '02:05');
});

test('appendLiveTranscriptChunk preserves word spacing without breaking subword pieces', () => {
  let out = '';
  for (const chunk of ['Welcome to', ' ORBITAL RESQ.', 'We are', ' monitoring', ' Duki Tehsil.']) {
    out = appendLiveTranscriptChunk(out, chunk);
  }
  assert.equal(out, 'Welcome to ORBITAL RESQ. We are monitoring Duki Tehsil.');

  assert.equal(appendLiveTranscriptChunk('wild', 'fire'), 'wildfire');
  assert.equal(appendLiveTranscriptChunk('54 ', ' out'), '54 out');
});
