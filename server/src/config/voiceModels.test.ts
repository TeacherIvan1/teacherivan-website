import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEEPGRAM_AURA2_VOICES,
  normalizeSpokenLanguage,
  normalizeTutorPersona,
  resolveDeepgramTtsModels,
} from './voiceModels.js';

test('maps Teacher Ivan and Emma primary + audition alternative Aura-2 voices per language', () => {
  assert.strictEqual(DEEPGRAM_AURA2_VOICES['teacher-ivan'].en, 'aura-2-aries-en');
  assert.strictEqual(DEEPGRAM_AURA2_VOICES['teacher-ivan'].enAlternative, 'aura-2-arcas-en');
  assert.strictEqual(DEEPGRAM_AURA2_VOICES['teacher-ivan'].es, 'aura-2-sirio-es');

  assert.strictEqual(DEEPGRAM_AURA2_VOICES.emma.en, 'aura-2-vesta-en');
  assert.strictEqual(DEEPGRAM_AURA2_VOICES.emma.enAlternative, 'aura-2-helena-en');
  assert.strictEqual(DEEPGRAM_AURA2_VOICES.emma.es, 'aura-2-estrella-es');
});

test('resolveDeepgramTtsModels routes persona + spoken content language cleanly without inferring from transcript', () => {
  const saved = {
    ivanEn: process.env.DEEPGRAM_TTS_MODEL_IVAN,
    ivanEs: process.env.DEEPGRAM_TTS_MODEL_IVAN_ES,
    emmaEn: process.env.DEEPGRAM_TTS_MODEL_EMMA,
    emmaEs: process.env.DEEPGRAM_TTS_MODEL_EMMA_ES,
  };
  delete process.env.DEEPGRAM_TTS_MODEL_IVAN;
  delete process.env.DEEPGRAM_TTS_MODEL_IVAN_ES;
  delete process.env.DEEPGRAM_TTS_MODEL_EMMA;
  delete process.env.DEEPGRAM_TTS_MODEL_EMMA_ES;

  try {
    const ivanEn = resolveDeepgramTtsModels({ persona: 'teacher-ivan', language: 'en' });
    assert.strictEqual(ivanEn.primary, 'aura-2-aries-en');
    assert.strictEqual(ivanEn.fallback, 'aura-2-arcas-en');

    const ivanEnAlt = resolveDeepgramTtsModels({
      persona: 'teacher-ivan',
      language: 'en',
      useAuditionAlternative: true,
    });
    assert.strictEqual(ivanEnAlt.primary, 'aura-2-arcas-en');
    assert.strictEqual(ivanEnAlt.fallback, 'aura-2-aries-en');

    const ivanEs = resolveDeepgramTtsModels({ persona: 'teacher-ivan', language: 'es' });
    assert.strictEqual(ivanEs.primary, 'aura-2-sirio-es');

    const emmaEn = resolveDeepgramTtsModels({ persona: 'emma', language: 'en' });
    assert.strictEqual(emmaEn.primary, 'aura-2-vesta-en');
    assert.strictEqual(emmaEn.fallback, 'aura-2-helena-en');

    const emmaEnAlt = resolveDeepgramTtsModels({
      persona: 'emma',
      language: 'en',
      useAuditionAlternative: true,
    });
    assert.strictEqual(emmaEnAlt.primary, 'aura-2-helena-en');
    assert.strictEqual(emmaEnAlt.fallback, 'aura-2-vesta-en');

    const emmaEs = resolveDeepgramTtsModels({ persona: 'emma', language: 'es' });
    assert.strictEqual(emmaEs.primary, 'aura-2-estrella-es');
  } finally {
    if (saved.ivanEn !== undefined) process.env.DEEPGRAM_TTS_MODEL_IVAN = saved.ivanEn;
    if (saved.ivanEs !== undefined) process.env.DEEPGRAM_TTS_MODEL_IVAN_ES = saved.ivanEs;
    if (saved.emmaEn !== undefined) process.env.DEEPGRAM_TTS_MODEL_EMMA = saved.emmaEn;
    if (saved.emmaEs !== undefined) process.env.DEEPGRAM_TTS_MODEL_EMMA_ES = saved.emmaEs;
  }
});

test('resolveDeepgramTtsModels honors environment model overrides and normalizes inputs', () => {
  const prev = process.env.DEEPGRAM_TTS_MODEL_IVAN_ES;
  process.env.DEEPGRAM_TTS_MODEL_IVAN_ES = 'aura-2-custom-es';
  try {
    assert.strictEqual(normalizeTutorPersona('Emma'), 'emma');
    assert.strictEqual(normalizeTutorPersona('unknown'), 'teacher-ivan');
    assert.strictEqual(normalizeSpokenLanguage('es-BO'), 'es');
    assert.strictEqual(normalizeSpokenLanguage('en-US'), 'en');

    const resolved = resolveDeepgramTtsModels({ persona: 'teacher-ivan', language: 'es-BO' });
    assert.strictEqual(resolved.primary, 'aura-2-custom-es');
    assert.strictEqual(resolved.fallback, 'aura-2-sirio-es');
  } finally {
    if (prev === undefined) delete process.env.DEEPGRAM_TTS_MODEL_IVAN_ES;
    else process.env.DEEPGRAM_TTS_MODEL_IVAN_ES = prev;
  }
});
