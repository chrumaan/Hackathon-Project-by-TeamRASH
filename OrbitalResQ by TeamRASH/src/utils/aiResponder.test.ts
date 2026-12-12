import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ORBITAL_AI_CHAT_SYSTEM_INSTRUCTION,
  ORBITAL_LIVE_SYSTEM_INSTRUCTION_PREFIX,
  buildIntelligentFallbackResponse,
  classifyPromptIntent,
  detectImageMimeFromBase64,
} from './aiResponder';

const SAMPLE_CONTEXT =
  'Region: Sindh River Corridor | Location: Sukkur, Pakistan (27.7052, 68.8574, 62 m ASL)\n' +
  'Telemetry: Disaster Possibility: 38%, Flood: 42%, Wildfire: 22% (FWI 18/100 LOW)\n' +
  'Landforms: Sukkur Basin riverine plain.\n' +
  'Comparison: 6M vs 1Y Most Recent Disaster: Indus Surge.';

test('system instructions explicitly prohibit regional refusal and prioritize uploaded images', () => {
  assert.ok(ORBITAL_AI_CHAT_SYSTEM_INSTRUCTION.includes('UPLOADED IMAGE PRIORITY'));
  assert.ok(ORBITAL_AI_CHAT_SYSTEM_INSTRUCTION.includes("NEVER say \"I am not currently working in that area"));
  assert.ok(ORBITAL_AI_CHAT_SYSTEM_INSTRUCTION.includes('OUT-OF-CONTEXT'));
  assert.ok(ORBITAL_LIVE_SYSTEM_INSTRUCTION_PREFIX.includes('Never say "I am not currently working in that area'));
});

test('detectImageMimeFromBase64 resolves magic bytes and aliases accurately', () => {
  assert.equal(detectImageMimeFromBase64('iVBORw0KGgoAAAANSUhEUg==', 'image/jpeg'), 'image/png');
  assert.equal(detectImageMimeFromBase64('/9j/4AAQSkZJRg==', 'image/png'), 'image/jpeg');
  assert.equal(detectImageMimeFromBase64('UklGRh4AAABXRUJQ', ''), 'image/webp');
  assert.equal(detectImageMimeFromBase64('unknown', 'image/jpg'), 'image/jpeg');
});

test('classifyPromptIntent separates active telemetry, global regions, and out-of-context queries', () => {
  assert.equal(classifyPromptIntent('What is the flood risk right now?'), 'active_telemetry');
  assert.equal(classifyPromptIntent('Tell me about volcano risk in Tokyo Japan'), 'other_region_or_general');
  assert.equal(classifyPromptIntent('Why is the sky blue?'), 'out_of_context');
});

test('fallback responder answers out-of-context and global-region queries without refusing', () => {
  const outCtx = buildIntelligentFallbackResponse('Why is the sky blue?', SAMPLE_CONTEXT);
  assert.equal(outCtx.answer.toLowerCase().includes('not currently working in that area'), false);
  assert.ok(outCtx.answer.toLowerCase().includes('rayleigh') || outCtx.answer.length > 20);

  const otherRegion = buildIntelligentFallbackResponse('Tell me about earthquake risk in Tokyo Japan', SAMPLE_CONTEXT);
  assert.equal(otherRegion.answer.toLowerCase().includes("can't explain"), false);
  assert.ok(otherRegion.answer.toLowerCase().includes('pacific ring of fire'));
  assert.ok(otherRegion.answer.toLowerCase().includes('globally'));
});


