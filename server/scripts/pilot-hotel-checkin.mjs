/**
 * Text-based live Gemini pilot for the A2-B1 Hotel Check-In scenario across 3 learner profiles:
 *   1) Hesitant beginner ("Can you give me one more towel?")
 *   2) Learner needing brief clarification / hesitant partial reply
 *   3) Error-free learner ("Could I have an extra towel, please?")
 *
 * Uses the exact production `buildSystemInstruction` + Gemini model (`gemini-3.5-flash-lite`)
 * + `generateSessionReport` pipeline when GEMINI_API_KEY is configured in server/.env.
 */

import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { HOTEL_CHECKIN_SCENARIO } from '../../client/src/modules/teaching/teachingStore.ts';
import { buildSystemInstruction } from '../../client/src/modules/teaching/instructionBuilder.ts';
import { generateSessionReport } from '../src/services/reportService.ts';

dotenv.config({ path: resolve(process.cwd(), 'server/.env') });

const PROFILES = [
  {
    name: '1. Hesitant Beginner (Fluency mode)',
    level: 'beginner',
    correctionMode: 'conversation',
    learnerLines: [
      'Yes, I have a reservation for two nights.',
      "It's under García. Can you give me one more towel?",
      'Room 204. Thank you.',
    ],
  },
  {
    name: '2. Learner Needing Clarification (Fluency mode)',
    level: 'beginner',
    correctionMode: 'conversation',
    learnerLines: [
      'Hi... my booking...',
      'Sorry, under Silva. For Friday.',
      'No, just the room key please.',
    ],
  },
  {
    name: '3. Error-Free Learner (Active Correction mode)',
    level: 'intermediate',
    correctionMode: 'coaching',
    learnerLines: [
      'Hello, I have a reservation under Morales for two nights.',
      'Could I have an extra towel, please?',
      'That sounds great, thank you.',
    ],
  },
];

function analyzeTutorReply(text) {
  const clean = text.trim();
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean).length;
  const questions = (clean.match(/\?/g) || []).length;
  const hasGreatJob = /\bgreat job\b/i.test(clean);
  return { sentences, questions, hasGreatJob };
}

async function run() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    console.log('SKIPPED LIVE HOTEL PILOT: GEMINI_API_KEY is not configured in server/.env.');
    return;
  }

  const ai = new GoogleGenAI({ apiKey });
  const model = process.env.GEMINI_TUTOR_MODEL?.trim() || 'gemini-3.5-flash-lite';
  let hadFailure = false;

  for (const profile of PROFILES) {
    console.log(`\n=== ${profile.name} ===`);
    const systemInstruction = buildSystemInstruction({
      level: profile.level,
      correctionMode: profile.correctionMode,
      persona: 'teacher-ivan',
      scenario: HOTEL_CHECKIN_SCENARIO,
    });

    const history = [];
    const transcript = [];

    // Opening tutor line matching hotel check-in prompt
    const opening = 'Hi! Welcome to the hotel. Do you have a reservation?';
    console.log(`Tutor: ${opening}`);
    history.push({ role: 'user', parts: [{ text: 'Start the hotel check-in roleplay with your greeting question.' }] });
    history.push({ role: 'model', parts: [{ text: opening }] });
    transcript.push({ role: 'assistant', content: opening });

    let greatJobCount = 0;
    for (const line of profile.learnerLines) {
      console.log(`Learner: ${line}`);
      transcript.push({ role: 'user', content: line });
      history.push({ role: 'user', parts: [{ text: line }] });

      try {
        const res = await ai.models.generateContent({
          model,
          contents: history,
          config: {
            systemInstruction,
            temperature: 0.3,
            maxOutputTokens: 120,
          },
        });
        const reply = (res.text || '').trim();
        const stats = analyzeTutorReply(reply);
        if (stats.hasGreatJob) greatJobCount++;
        console.log(`Tutor: ${reply}  [sentences=${stats.sentences}, questions=${stats.questions}, greatJob=${stats.hasGreatJob}]`);
        history.push({ role: 'model', parts: [{ text: reply }] });
        transcript.push({ role: 'assistant', content: reply });
      } catch (err) {
        hadFailure = true;
        console.error(`Tutor generation failed: ${err instanceof Error ? err.message : String(err)}`);
        break;
      }
    }

    const reportResult = await generateSessionReport({
      turns: transcript,
      level: profile.level,
      correctionMode: profile.correctionMode,
      scenario: HOTEL_CHECKIN_SCENARIO,
      durationSeconds: 55,
      feedbackLanguage: 'es',
      isDiagnostic: false,
    });

    if (reportResult.tooShort || !reportResult.report) {
      console.log(`Report: tooShort (${reportResult.message})`);
    } else {
      const r = reportResult.report;
      console.log(`Report modelUsed=${r.modelUsed}, lang=${r.feedbackLanguage}, greatJobRepeats=${greatJobCount}`);
      console.log(`Strength[0]: ${r.strengths[0]}`);
      console.log(`topErrors (${r.topErrors.length}): ${JSON.stringify(r.topErrors)}`);
      console.log(`practiceFocus (${r.practiceFocus.mode}): ${r.practiceFocus.originalEn || '-'} -> ${r.practiceFocus.correctedEn || r.practiceFocus.targetPhraseEn}`);
      console.log(`Explanation: ${r.practiceFocus.explanation}`);
      console.log(`Retry Q: ${r.practiceFocus.followUpQuestionEn}`);
    }
  }

  if (hadFailure) {
    process.exitCode = 1;
  }
}

void run();

