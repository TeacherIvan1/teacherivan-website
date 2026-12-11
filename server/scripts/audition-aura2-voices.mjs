/**
 * Synthetic Aura-2 audition utility (no PII, synthetic text only).
 * Auditions primary and alternative English/Spanish voices against Deepgram TTS
 * when DEEPGRAM_API_KEY is configured in the environment.
 */

import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DEEPGRAM_AURA2_VOICES } from '../src/config/voiceModels.ts';

const SYNTHETIC_ENGLISH_LINE = 'Take your time. What did you do last weekend?';
const SYNTHETIC_SPANISH_LINE = "Buen intento. En inglés, 'agree' ya es un verbo. Probemos con otra pregunta.";

const AUDITION_MATRIX = [
  { persona: 'teacher-ivan', role: 'en-primary', language: 'en', model: DEEPGRAM_AURA2_VOICES['teacher-ivan'].en, text: SYNTHETIC_ENGLISH_LINE },
  { persona: 'teacher-ivan', role: 'en-audition-alt', language: 'en', model: DEEPGRAM_AURA2_VOICES['teacher-ivan'].enAlternative, text: SYNTHETIC_ENGLISH_LINE },
  { persona: 'teacher-ivan', role: 'es-primary', language: 'es', model: DEEPGRAM_AURA2_VOICES['teacher-ivan'].es, text: SYNTHETIC_SPANISH_LINE },
  { persona: 'emma', role: 'en-primary', language: 'en', model: DEEPGRAM_AURA2_VOICES.emma.en, text: SYNTHETIC_ENGLISH_LINE },
  { persona: 'emma', role: 'en-audition-alt', language: 'en', model: DEEPGRAM_AURA2_VOICES.emma.enAlternative, text: SYNTHETIC_ENGLISH_LINE },
  { persona: 'emma', role: 'es-primary', language: 'es', model: DEEPGRAM_AURA2_VOICES.emma.es, text: SYNTHETIC_SPANISH_LINE },
];

function wrapPcm24kAsWav(pcm) {
  const header = Buffer.alloc(44);
  const sampleRate = 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

async function run() {
  const args = new Set(process.argv.slice(2));
  const shouldWrite = args.has('--write');
  const strict = args.has('--strict');
  const apiKey = process.env.DEEPGRAM_API_KEY?.trim();

  console.log('Aura-2 Synthetic Audition Matrix:');
  for (const item of AUDITION_MATRIX) {
    console.log(`  - ${item.persona} [${item.role}] (${item.language}): ${item.model} -> "${item.text}"`);
  }

  if (!apiKey) {
    console.log('\nSKIPPED LIVE SYNTHESIS: DEEPGRAM_API_KEY is not configured in this environment.');
    if (strict) process.exitCode = 1;
    return;
  }

  const outDir = resolve(tmpdir(), 'teacher-ivan-aura2-audition');
  if (shouldWrite) {
    mkdirSync(outDir, { recursive: true });
  }

  let failures = 0;
  for (const item of AUDITION_MATRIX) {
    const params = new URLSearchParams({
      model: item.model,
      encoding: 'linear16',
      sample_rate: '24000',
      container: 'none',
    });
    const startedAt = Date.now();
    try {
      const response = await fetch(`https://api.deepgram.com/v1/speak?${params}`, {
        method: 'POST',
        headers: {
          Authorization: `Token ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: item.text }),
      });
      const elapsedMs = Date.now() - startedAt;
      if (!response.ok) {
        failures++;
        console.log(`FAIL ${item.model}: HTTP ${response.status} (${elapsedMs}ms)`);
        continue;
      }
      const raw = Buffer.from(await response.arrayBuffer());
      const evenLen = raw.length - (raw.length % 2);
      const pcm = evenLen === raw.length ? raw : raw.subarray(0, evenLen);
      const durationSec = (pcm.length / 48000).toFixed(2);
      let fileNote = '';
      if (shouldWrite) {
        const filePath = join(outDir, `${item.persona}-${item.role}-${item.model}.wav`);
        writeFileSync(filePath, wrapPcm24kAsWav(pcm));
        fileNote = ` -> saved ${filePath}`;
      }
      console.log(`OK   ${item.model}: ${pcm.length} bytes (~${durationSec}s audio) in ${elapsedMs}ms${fileNote}`);
    } catch (err) {
      failures++;
      console.log(`ERR  ${item.model}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (failures > 0) {
    process.exitCode = 1;
  }
}

void run();
