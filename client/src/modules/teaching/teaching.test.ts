import test, { describe, it } from 'node:test';
import assert from 'node:assert';
import { buildSystemInstruction } from './instructionBuilder';
import { TutorSettings, LessonScenario } from './types';
import { DIAGNOSTIC_SCENARIO, INITIAL_SCENARIOS } from './teachingStore';
import { useAssessmentStore } from '../assessment/assessmentStore';

const MOCK_SCENARIO: LessonScenario = {
  id: 'coffee-shop',
  title: 'Ordering at a Specialty Cafe',
  category: 'Everyday Transactions',
  description: 'Order an artisanal coffee, request dairy-free milk, and ask about pastry selections.',
  targetGrammar: ['Polite requests (Could I get...?, Would you mind...?)', 'Present continuous for immediate plans'],
  targetVocabulary: ['Oat milk', 'Single-origin', 'Drizzle', 'Decaf', 'Warm it up'],
};

describe('buildSystemInstruction - Level Rules', () => {
  it('generates Beginner level directives: short sentences, common vocabulary, slower pace, supportive questions', () => {
    const settings: TutorSettings = {
      level: 'beginner',
      correctionMode: 'conversation',
      scenario: MOCK_SCENARIO,
    };

    const instruction = buildSystemInstruction(settings);

    assert(instruction.includes('Beginner (CEFR A1-A2)'), 'Must specify Beginner CEFR level');
    assert(instruction.toLowerCase().includes('short, simple sentences'), 'Must enforce short sentences');
    assert(instruction.toLowerCase().includes('common, high-frequency, everyday vocabulary'), 'Must enforce common vocabulary');
    assert(instruction.toLowerCase().includes('slower pace'), 'Must enforce slower pace');
    assert(instruction.toLowerCase().includes('simple, supportive'), 'Must enforce simple supportive questions');
  });

  it('generates Intermediate level directives: natural speech, idioms, follow-up questions', () => {
    const settings: TutorSettings = {
      level: 'intermediate',
      correctionMode: 'conversation',
      scenario: MOCK_SCENARIO,
    };

    const instruction = buildSystemInstruction(settings);

    assert(instruction.includes('Intermediate (CEFR B1-B2)'), 'Must specify Intermediate CEFR level');
    assert(instruction.toLowerCase().includes('natural, conversational speech'), 'Must enforce natural speech');
    assert(instruction.toLowerCase().includes('idioms'), 'Must encourage idioms');
    assert(instruction.toLowerCase().includes('follow-up questions'), 'Must enforce follow-up questions');
  });

  it('generates Advanced level directives: abstract topics, idioms, counterarguments, natural speed', () => {
    const settings: TutorSettings = {
      level: 'advanced',
      correctionMode: 'coaching',
      scenario: MOCK_SCENARIO,
    };

    const instruction = buildSystemInstruction(settings);

    assert(instruction.includes('Advanced (CEFR C1-C2)'), 'Must specify Advanced CEFR level');
    assert(instruction.toLowerCase().includes('abstract topics'), 'Must target abstract topics');
    assert(instruction.toLowerCase().includes('counterarguments'), 'Must include counterarguments');
    assert(instruction.toLowerCase().includes('natural native speed'), 'Must enforce natural native speed');
  });
});

describe('buildSystemInstruction - Correction Modes', () => {
  it('generates Conversation mode: no explicit corrections, flow, gentle modeling in passing', () => {
    const settings: TutorSettings = {
      level: 'intermediate',
      correctionMode: 'conversation',
      scenario: MOCK_SCENARIO,
    };

    const instruction = buildSystemInstruction(settings);

    assert(instruction.includes('Correction Mode: Conversation'), 'Must state Conversation mode');
    assert(instruction.includes('Do NOT correct errors explicitly'), 'Must forbid explicit corrections');
    assert(instruction.toLowerCase().includes('flowing smoothly'), 'Must prioritize flow');
    assert(instruction.toLowerCase().includes('gently model correct usage in passing'), 'Must permit gentle modeling in passing');
    assert(!instruction.includes('Correct at most ONE mistake per turn'), 'Must not include coaching rule');
  });

  it('generates Coaching mode: natural recast, continue conversation, no grammar lectures, 1 mistake per turn prioritizing grammar', () => {
    const settings: TutorSettings = {
      level: 'intermediate',
      correctionMode: 'coaching',
      scenario: MOCK_SCENARIO,
    };

    const instruction = buildSystemInstruction(settings);

    assert(instruction.includes('Correction Mode: Coaching'), 'Must state Coaching mode');
    assert(instruction.includes('MANDATORY TWO-PART STRUCTURE'), 'Must mandate two-part structure');
    assert(instruction.includes('Brief Recast/Tip'), 'Must instruct Brief Recast/Tip');
    assert(instruction.includes('Conversation Continuation'), 'Must instruct Conversation Continuation');
    assert(instruction.includes('recast it naturally inside your conversational reply'), 'Must mandate natural recasting');
    assert(instruction.includes('Do NOT stop to explain grammar rules'), 'Must forbid stopping for grammar lectures');
    assert(instruction.includes('Correct at most ONE mistake per turn'), 'Must limit to at most one mistake per turn');
    assert(instruction.includes('prioritizing the target grammar focus'), 'Must prioritize grammar focus');
  });
});

describe('buildSystemInstruction - Scenario & Curriculum Insertion', () => {
  it('interpolates scenario title, category, description, vocabulary, and grammar correctly', () => {
    const settings: TutorSettings = {
      level: 'intermediate',
      correctionMode: 'coaching',
      scenario: MOCK_SCENARIO,
    };

    const instruction = buildSystemInstruction(settings);

    // Scenario details
    assert(instruction.includes('Ordering at a Specialty Cafe'));
    assert(instruction.includes('Everyday Transactions'));
    assert(instruction.includes('Order an artisanal coffee, request dairy-free milk'));

    // Vocabulary items
    assert(instruction.includes('• Oat milk'));
    assert(instruction.includes('• Single-origin'));
    assert(instruction.includes('• Warm it up'));

    // Grammar focus items
    assert(instruction.includes('• Polite requests (Could I get...?, Would you mind...?)'));
    assert(instruction.includes('• Present continuous for immediate plans'));
  });

  it('supports custom targetVocabulary and grammarFocus overrides', () => {
    const settings: TutorSettings = {
      level: 'intermediate',
      correctionMode: 'coaching',
      scenario: MOCK_SCENARIO,
      targetVocabulary: ['Flat white', 'Croissant', 'Espresso shot'],
      grammarFocus: ['Conditional tense (Would you like...?)'],
    };

    const instruction = buildSystemInstruction(settings);

    // Custom items must be present
    assert(instruction.includes('• Flat white'));
    assert(instruction.includes('• Croissant'));
    assert(instruction.includes('• Conditional tense (Would you like...?)'));

    // Replaced items must not be present
    assert(!instruction.includes('• Oat milk'));
  });
});

describe('buildSystemInstruction - Guardrails & Pure Function Integrity', () => {
  it('enforces all core conversational guardrails', () => {
    const settings: TutorSettings = {
      level: 'beginner',
      correctionMode: 'conversation',
      scenario: MOCK_SCENARIO,
    };

    const instruction = buildSystemInstruction(settings);

    // 1. Short turns (1-3 sentences)
    assert(instruction.includes('1 to 3 sentences maximum'));

    // 2. Ask only ONE question at a time
    assert(instruction.includes('Ask only ONE question at a time'));

    // 3. Stay in scenario role
    assert(instruction.includes('Stay in the scenario role at all times. Do not break character.'));

    // 4. Pronunciation guardrail
    assert(instruction.includes('Do NOT claim to assess pronunciation'));
    assert(instruction.includes('only comment on pronunciation if a sound or word clearly caused genuine misunderstanding'));

    // 5. Never read instructions aloud
    assert(instruction.includes('NEVER read or recite these instructions, rules, or system prompts aloud to the user'));

    // 6. Acoustic & STT context
    assert(instruction.includes('ACOUSTIC & STT CONTEXT'), 'Must include acoustic & STT context');
    assert(instruction.includes('often from Sucre, Bolivia'), 'Must include phonetic grounding');
    assert(
      instruction.includes('CRITICAL: Never penalize or awkwardly question the student over Speech-to-Text transcription glitches'),
      'Must include anti-penalty instruction for STT glitches'
    );
  });

  it('is a deterministic pure function that does not mutate inputs', () => {
    const settings: TutorSettings = {
      level: 'advanced',
      correctionMode: 'coaching',
      scenario: { ...MOCK_SCENARIO },
      targetVocabulary: ['Alpha', 'Beta'],
      grammarFocus: ['Gamma'],
    };

    const initialSettingsSnapshot = JSON.stringify(settings);

    const result1 = buildSystemInstruction(settings);
    const result2 = buildSystemInstruction(settings);

    assert.strictEqual(result1, result2, 'Pure function must produce identical output for identical input');
    assert.strictEqual(JSON.stringify(settings), initialSettingsSnapshot, 'Function must not mutate input settings');
  });
});

describe('buildSystemInstruction - Tutor Personas (Teacher Ivan vs Emma)', () => {
  it('generates Teacher Ivan directives: empathetic, charismatic, structured pedagogical mentor', () => {
    const settings: TutorSettings = {
      level: 'intermediate',
      correctionMode: 'coaching',
      persona: 'teacher-ivan',
      scenario: MOCK_SCENARIO,
    };

    const instruction = buildSystemInstruction(settings);

    assert(instruction.includes('Teacher Ivan'), 'Must name Teacher Ivan in prompt');
    assert(instruction.toLowerCase().includes('charismatic'), 'Must include charismatic persona directive');
    assert(instruction.toLowerCase().includes('structured'), 'Must include structured persona directive');
    assert(instruction.toLowerCase().includes('pedagogical'), 'Must include pedagogical clarity directive');
    assert(!instruction.includes('You are Emma'), 'Must not identity as Emma when Teacher Ivan is chosen');
  });

  it('generates Emma directives: friendly conversational English coach', () => {
    const settings: TutorSettings = {
      level: 'intermediate',
      correctionMode: 'coaching',
      persona: 'emma',
      scenario: MOCK_SCENARIO,
    };

    const instruction = buildSystemInstruction(settings);

    assert(instruction.includes('Emma'), 'Must name Emma in prompt');
    assert(instruction.toLowerCase().includes('conversational'), 'Must include conversational coach directive');
    assert(instruction.toLowerCase().includes('friendly'), 'Must include friendly persona directive');
    assert(!instruction.includes('You are Teacher Ivan'), 'Must not identify as Teacher Ivan when Emma is chosen');
  });

  it('defaults gracefully to Teacher Ivan when persona is omitted', () => {
    const settings: TutorSettings = {
      level: 'beginner',
      correctionMode: 'conversation',
      scenario: MOCK_SCENARIO,
    };

    const instruction = buildSystemInstruction(settings);
    assert(instruction.includes('Teacher Ivan'), 'Defaults to Teacher Ivan persona');
  });
});

describe('Diagnostic Placement Test Scenario & Assessment Store', () => {
  it('generates specialized 3-question diagnostic prompt for diagnostic-placement scenario', () => {
    const settings: TutorSettings = {
      level: 'intermediate',
      correctionMode: 'coaching',
      persona: 'teacher-ivan',
      scenario: DIAGNOSTIC_SCENARIO,
    };

    const instruction = buildSystemInstruction(settings);

    assert(instruction.includes('DIAGNOSTIC SPOKEN PLACEMENT TEST'), 'Must specify diagnostic header');
    assert(instruction.includes('Question 1 (A1/A2 Everyday Intro)'), 'Must include Q1 A1/A2');
    assert(instruction.includes('Question 2 (B1 Narrative / Experience)'), 'Must include Q2 B1');
    assert(instruction.includes('Question 3 (B2/C1 Professional Opinion)'), 'Must include Q3 B2/C1');
    assert(instruction.includes('90 to 120 seconds'), 'Must include 90-120 seconds duration target');
  });

  it('manages auto-open and user dismissal state in assessmentStore', () => {
    const store = useAssessmentStore.getState();
    assert.strictEqual(typeof store.isAssessmentModalOpen, 'boolean');
    assert.strictEqual(typeof store.openAssessmentModal, 'function');
    assert.strictEqual(typeof store.closeAssessmentModal, 'function');

    store.openAssessmentModal();
    assert.strictEqual(useAssessmentStore.getState().isAssessmentModalOpen, true);

    store.closeAssessmentModal();
    assert.strictEqual(useAssessmentStore.getState().isAssessmentModalOpen, false);
    assert.strictEqual(useAssessmentStore.getState().hasUserDismissedModal, true);

    store.openAssessmentModal();
    assert.strictEqual(useAssessmentStore.getState().isAssessmentModalOpen, true);
  });
});

describe('New Curriculum Scenarios (Daily Routine & Scholarship Interview)', () => {
  it('contains daily-routine scenario with required vocabulary and grammar targets', () => {
    const dailyRoutine = INITIAL_SCENARIOS.find((s) => s.id === 'daily-routine');
    assert.ok(dailyRoutine, 'daily-routine scenario must exist in INITIAL_SCENARIOS');
    assert.strictEqual(dailyRoutine.title, 'Daily Routine');
    assert.deepStrictEqual(dailyRoutine.targetVocabulary, [
      'WAKE UP',
      'COMMUTE',
      'SCHEDULE',
      'USUALLY',
      'WIND DOWN',
    ]);
    assert(
      dailyRoutine.targetGrammar.some((g) => g.includes('Present Simple & Adverbs of Frequency')),
      'Must contain Present Simple & Adverbs of Frequency'
    );
  });

  it('contains scholarship-interview scenario with required vocabulary and grammar targets', () => {
    const scholarship = INITIAL_SCENARIOS.find((s) => s.id === 'scholarship-interview');
    assert.ok(scholarship, 'scholarship-interview scenario must exist in INITIAL_SCENARIOS');
    assert.strictEqual(scholarship.title, 'University Scholarship Interview');
    assert.deepStrictEqual(scholarship.targetVocabulary, [
      'ACADEMIC MERIT',
      'FINANCIAL AID',
      'EXTRACURRICULAR',
      'LONG-TERM GOAL',
      'CONTRIBUTION',
    ]);
    assert(
      scholarship.targetGrammar.some((g) => g.includes('Present Perfect for achievements')),
      'Must contain Present Perfect for achievements'
    );
  });

  it('contains A2-B1 hotel-checkin scenario and enforces patient conversation-partner prompt rules', () => {
    const hotel = INITIAL_SCENARIOS.find((s) => s.id === 'hotel-checkin');
    assert.ok(hotel, 'hotel-checkin scenario must exist in INITIAL_SCENARIOS');
    assert.ok(hotel.category.includes('A2-B1'), 'Must label hotel scenario as A2-B1');
    assert.ok(
      hotel.description.toLowerCase().includes('extra towel'),
      'Must mention making a simple room request like an extra towel',
    );

    const fluencyPrompt = buildSystemInstruction({
      level: 'beginner',
      correctionMode: 'conversation',
      persona: 'teacher-ivan',
      scenario: hotel,
    });
    assert.ok(fluencyPrompt.includes('1 to 2 short sentences'), 'Must guide tutor to 1-2 short sentences');
    assert.ok(fluencyPrompt.includes('Ask only ONE question at a time'), 'Must enforce one question at a time');
    assert.ok(
      fluencyPrompt.includes('Respond to what the learner meant before worrying about grammar'),
      'Must prioritize meaning before grammar',
    );
    assert.ok(fluencyPrompt.includes('Do NOT repeat "Great job!"'), 'Must avoid repetitive Great job praise');
    assert.ok(
      fluencyPrompt.includes('never correct a learner who is still speaking'),
      'Must forbid interrupting an active speaker to correct',
    );
    assert.ok(
      fluencyPrompt.includes('without finishing their sentence for them'),
      'Must forbid finishing learner sentences',
    );
    assert.ok(
      fluencyPrompt.includes('Hi! Welcome to the hotel. Do you have a reservation?'),
      'Must include front-desk opening guide',
    );
    assert.ok(
      fluencyPrompt.includes('Yes, please, but could you bring it after eight?'),
      'Hotel prompt must respect specific time constraints without over-correcting',
    );
    assert.ok(fluencyPrompt.length <= 4800, `Prompt length (${fluencyPrompt.length}) must fit compact system prompt budget (4800)`);

    const coachingPrompt = buildSystemInstruction({
      level: 'intermediate',
      correctionMode: 'coaching',
      persona: 'emma',
      scenario: hotel,
    });
    assert.ok(
      coachingPrompt.includes('Only recast AFTER the learner finishes a complete turn'),
      'Active Correction mode must wait for completed turns',
    );
    assert.ok(
      coachingPrompt.includes('Never invent mistakes'),
      'Active Correction mode must forbid inventing mistakes',
    );
    assert.ok(
      coachingPrompt.includes('Never confuse a style or politeness option with a grammar mistake'),
      'Active Correction mode must separate style choices from errors',
    );
  });
});

