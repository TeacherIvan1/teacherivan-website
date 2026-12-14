import { GoogleGenAI } from '@google/genai';
import type { LearningGoals, StudentPlan } from './userStore.js';
import { sanitizeInput, wrapStudentInput, SYSTEM_GUARDRAILS } from '../utils/promptGuard.js';
import { isAlreadyPoliteGrammaticalRequest } from './reportService.js';
import {
  type CefrBand,
  type WeeklyRoadmapMilestone,
  CEFR_STANDARDS_MATRIX,
  normalizeCefrBand,
  translateGoalSummaryEs,
  getDayCefrStandard,
  buildMultiWeekLearningMap,
} from './cefrStandards.js';
export type { LearningGoals };

export interface SprintDay {
  day: 'D1' | 'D2' | 'D3' | 'D4' | 'D5';
  type: 'Receptive Input' | 'Structural Processing' | 'Async Oral Production' | 'Functional Writing Prompt' | 'Weekly Closure';
  title: string;
  titleEs?: string;
  time: string;
  description: string;
  descriptionEs?: string;
  targetCollocations: string[];
  simulatorScenarioPreset: string;
  functionalWritingPrompt?: string;
  functionalWritingPromptEs?: string;
  highlight: string;
  highlightEs?: string;
  cefrBand?: CefrBand;
  cefrCode?: string;
  canDo?: string;
  canDoEs?: string;
  targetGrammar?: string;
  assessmentCheck?: string;
  assessmentCheckEs?: string;
  goalAlignment?: string;
  goalAlignmentEs?: string;
}

export interface GeneratedSprint {
  targetLevel: string;
  cefrBand?: CefrBand;
  primaryGoal: string;
  focusSkill: string;
  personalObjective: string;
  planTier?: StudentPlan;
  days: SprintDay[];
  learningMap?: WeeklyRoadmapMilestone[];
  generatedBy: 'gemini' | 'deterministic-fallback';
  modelUsed?: string;
}

function enrichSprintWithCefrStandards(
  sprint: GeneratedSprint,
  goals: LearningGoals,
  planTier: StudentPlan = 'free'
): GeneratedSprint {
  const cefrBand = normalizeCefrBand(goals.targetLevel);
  const enrichedDays = sprint.days.map((day, index) => {
    const std = getDayCefrStandard(goals, index, planTier);
    return {
      ...day,
      cefrBand: day.cefrBand || std.cefrBand,
      cefrCode: day.cefrCode || std.cefrCode,
      canDo: day.canDo || std.canDo,
      canDoEs: day.canDoEs || std.canDoEs,
      targetGrammar: day.targetGrammar || std.targetGrammar,
      assessmentCheck: day.assessmentCheck || std.assessmentCheck,
      assessmentCheckEs: day.assessmentCheckEs || std.assessmentCheckEs,
      goalAlignment: day.goalAlignment || std.goalAlignment,
      goalAlignmentEs: day.goalAlignmentEs || std.goalAlignmentEs,
    };
  });

  return {
    ...sprint,
    cefrBand,
    planTier,
    days: enrichedDays,
    learningMap: sprint.learningMap || buildMultiWeekLearningMap(goals, planTier),
  };
}

/**
 * Deterministic goal-based sprint generator ensuring instant, 100% reliable 
 * fallback with zero downtime or rate limit failure, with 100% bilingual EN | ES parity.
 */
export function getDeterministicSprint(
  goals: LearningGoals,
  planTier: StudentPlan = 'free'
): GeneratedSprint {
  const { targetLevel, primaryGoal, focusSkill, personalObjective } = goals;
  const { skillEs } = translateGoalSummaryEs(primaryGoal, focusSkill);

  const finalize = (rawSprint: GeneratedSprint) =>
    enrichSprintWithCefrStandards(rawSprint, goals, planTier);

  switch (primaryGoal) {
    case 'Tech & Job Interviews':
      return finalize({
        targetLevel,
        primaryGoal,
        focusSkill,
        personalObjective,
        generatedBy: 'deterministic-fallback',
        days: [
          {
            day: 'D1',
            type: 'Receptive Input',
            title: 'Technical Narrative & Behavioral Analysis',
            titleEs: 'Narrativa Técnica y Análisis Conductual',
            time: '10–12 min',
            description: `Listen to a Silicon Valley interview breakdown on articulating engineering trade-offs and leadership principles. Focus: ${focusSkill}.`,
            descriptionEs: `Escucha el desglose de una entrevista en Silicon Valley sobre cómo articular trade-offs de ingeniería y principios de liderazgo. Enfoque: ${skillEs}.`,
            targetCollocations: ['architectural trade-offs', 'drive consensus', 'scalability bottleneck', 'cross-functional alignment'],
            simulatorScenarioPreset: 'Tech Lead Behavioral Interview',
            highlight: 'Identify 4 high-impact verbs used to describe incident resolution.',
            highlightEs: 'Identifica 4 verbos de alto impacto para describir resolución de incidentes.',
          },
          {
            day: 'D2',
            type: 'Structural Processing',
            title: 'STAR Method Syntax & Past-Present Perfect Framing',
            titleEs: 'Sintaxis del Método STAR y Estructuración de Tiempos',
            time: '12–15 min',
            description: 'Master seamless transitions between past narrative (Situation/Task) and quantifiable present impact (Result).',
            descriptionEs: 'Domina transiciones fluidas entre la narrativa pasada (Situación/Tarea) y el impacto presente cuantificable (Resultado).',
            targetCollocations: ['spearheaded the migration', 'subsequently reduced latency by', 'mitigated single points of failure'],
            simulatorScenarioPreset: 'System Design Justification',
            highlight: 'Formulate 3 STAR narrative responses using contrasting past tenses.',
            highlightEs: 'Formula 3 respuestas en formato STAR contrastando tiempos pasados y perfectos.',
          },
          {
            day: 'D3',
            type: 'Async Oral Production',
            title: 'Voice Sprint: "Tell Me About a System Conflict"',
            titleEs: 'Sprint de Voz: "Conflicto Técnico y Negociación"',
            time: '10–15 min',
            description: 'Record a 90-second voice note detailing how you resolved a high-stakes technical disagreement. Receive audio recasting from Teacher Ivan.',
            descriptionEs: 'Graba una nota de voz de 90 segundos explicando cómo resolviste un desacuerdo técnico crítico. Recibe corrección en audio de Teacher Ivan.',
            targetCollocations: ['differing technical perspectives', 'data-backed compromise', 'post-mortem takeaways'],
            simulatorScenarioPreset: 'Conflict & Collaboration Simulation',
            highlight: 'Submit voice note on WhatsApp; receive personalized pronunciation correction within 24h.',
            highlightEs: 'Envía tu nota de voz por WhatsApp; recibe corrección fonética en menos de 24h.',
          },
          {
            day: 'D4',
            type: 'Functional Writing Prompt',
            title: 'Executive Follow-Up & Portfolio Pitch',
            titleEs: 'Correo Ejecutivo de Seguimiento y Propuesta de Valor',
            time: '15–20 min',
            description: `Draft an executive email synthesis addressing: "${personalObjective}". Anchor your technical value proposition.`,
            descriptionEs: `Redacta un correo ejecutivo de seguimiento alineado a: "${personalObjective}". Consolida tu propuesta de valor técnica.`,
            targetCollocations: ['thank you for the thoughtful discussion', 'further elaborating on our discussion regarding', 'key technical deliverables'],
            simulatorScenarioPreset: 'Post-Interview Thank You & Value Add',
            functionalWritingPrompt: `Write a 120-word professional follow-up email to the Hiring Committee specifically addressing your personal target: "${personalObjective}". Highlight one system bottleneck you discussed, propose an actionable solution with 2 collocations, and reaffirm your enthusiasm.`,
            functionalWritingPromptEs: `Escribe un correo formal de seguimiento de 80–120 palabras dirigido al Comité de Selección, enfocado en tu meta: "${personalObjective}". Destaca un desafío técnico abordado en la entrevista, propón una solución concreta con 2 colocaciones avanzadas y reafirma tu entusiasmo.`,
            highlight: 'Teacher Ivan provides written syntactic critique with CEFR band alignment.',
            highlightEs: 'Teacher Ivan proporciona retroalimentación sintáctica con nivelación MCER.',
          },
          {
            day: 'D5',
            type: 'Weekly Closure',
            title: 'Live AI Simulation & Metric Calibration',
            titleEs: 'Simulación de Voz en Vivo y Reporte Semanal',
            time: '10–15 min',
            description: 'Engage in a live interactive voice round with Emma simulating a Principal Engineer probing your career history.',
            descriptionEs: 'Participa en una ronda de voz interactiva con Emma simulando un Principal Engineer que evalúa tu trayectoria profesional.',
            targetCollocations: ['in retrospect', 'key architectural takeaway', 'strategic long-term vision'],
            simulatorScenarioPreset: 'Executive Engineering Final Round',
            highlight: 'Complete 3 turns to generate your comprehensive CEFR progress report.',
            highlightEs: 'Completa tu sesión para generar tu reporte integral de progreso para Teacher Ivan.',
          },
        ],
      });

    case 'University Scholarship':
      return finalize({
        targetLevel,
        primaryGoal,
        focusSkill,
        personalObjective,
        generatedBy: 'deterministic-fallback',
        days: [
          {
            day: 'D1',
            type: 'Receptive Input',
            title: 'Academic Statement & Purpose Dissection',
            titleEs: 'Ensayo Académico y Declaración de Propósito',
            time: '10–12 min',
            description: `Listen to Chevening & Fulbright alumni interviews breaking down community impact narratives. Focus on ${focusSkill}.`,
            descriptionEs: `Escucha entrevistas de becarios Chevening y Fulbright estructurando su impacto comunitario. Enfoque: ${skillEs}.`,
            targetCollocations: ['socioeconomic catalyst', 'scholarly rigor', 'sustainable development initiative', 'transformative potential'],
            simulatorScenarioPreset: 'Scholarship Committee Screening',
            highlight: 'Extract 3 rhetorical markers used to bridge academic theory and local impact.',
            highlightEs: 'Extrae 3 marcadores retóricos que conecten teoría académica e impacto social.',
          },
          {
            day: 'D2',
            type: 'Structural Processing',
            title: 'Causal Connectors & Conditional Vision Framing',
            titleEs: 'Conectores Causales y Proyección Condicional',
            time: '12–15 min',
            description: 'Master complex conditional structures ("Had I not encountered..., I would not have pioneered...").',
            descriptionEs: 'Domina estructuras condicionales avanzadas para articular tu visión a largo plazo.',
            targetCollocations: ['integral to my long-term vision', 'fostering regional resilience', 'bridging systemic disparities'],
            simulatorScenarioPreset: 'Academic Panel Q&A',
            highlight: 'Synthesize your research purpose into 2 complex compound sentences.',
            highlightEs: 'Sintetiza tu propósito académico en 2 oraciones compuestas de alto nivel.',
          },
          {
            day: 'D3',
            type: 'Async Oral Production',
            title: 'Voice Sprint: "Why You Deserve This Fellowship"',
            titleEs: 'Sprint de Voz: "Por Qué Merezco Esta Beca"',
            time: '10–15 min',
            description: 'Record a 90-second voice pitch articulating your personal leadership trajectory and dedication to your country.',
            descriptionEs: 'Graba un discurso de 90 segundos explicando tu liderazgo y compromiso de retorno para tu país.',
            targetCollocations: ['committed to reinvesting knowledge', 'catalyzing grassroots reform', 'interdisciplinary approach'],
            simulatorScenarioPreset: 'Scholarship Interview Panel',
            highlight: 'WhatsApp submission with personalized pronunciation feedback from Teacher Ivan.',
            highlightEs: 'Envío por WhatsApp con corrección natural de pronunciación personalizada de Teacher Ivan.',
          },
          {
            day: 'D4',
            type: 'Functional Writing Prompt',
            title: 'Academic Motivation Essay Excerpt',
            titleEs: 'Extracto de Ensayo de Motivación Académica',
            time: '15–20 min',
            description: `Craft an academic statement of intent directly addressing: "${personalObjective}".`,
            descriptionEs: `Redacta una declaración académica formal directamente enfocada en: "${personalObjective}".`,
            targetCollocations: ['my scholarly trajectory', 'compelling imperative', 'actionable roadmap'],
            simulatorScenarioPreset: 'Admissions & Grant Review',
            functionalWritingPrompt: `Write a 150-word scholarship motivation paragraph tailored to your goal: "${personalObjective}". Explicitly explain how this opportunity will empower you to create sustainable impact in your field, using at least 3 academic collocations.`,
            functionalWritingPromptEs: `Escribe un párrafo formal de motivación de beca de 80–120 palabras enfocado en: "${personalObjective}". Explica cómo esta oportunidad te permitirá generar un impacto sostenible, usando al menos 3 colocaciones académicas.`,
            highlight: 'Receive formal academic register critique and lexical precision feedback.',
            highlightEs: 'Recibe retroalimentación de registro académico formal y precisión léxica.',
          },
          {
            day: 'D5',
            type: 'Weekly Closure',
            title: 'Live Panel Simulation & CEFR Diagnostic',
            titleEs: 'Defensa ante Panel Académico en Vivo',
            time: '10–15 min',
            description: 'Live voice defense with Tutor Emma acting as Chair of the International Scholarship Board.',
            descriptionEs: 'Defensa oral en vivo con la tutora Emma simulando el comité de admisiones de la beca internacional.',
            targetCollocations: ['policy implementation', 'demonstrable community impact', 'scholarly contribution'],
            simulatorScenarioPreset: 'Scholarship Board Final Defense',
            highlight: 'Earn your weekly CEFR competency certificate and WPM speaking cadence score.',
            highlightEs: 'Genera tu certificación de avance semanal y reporte para Teacher Ivan.',
          },
        ],
      });

    case 'IELTS Exam Prep':
      return finalize({
        targetLevel,
        primaryGoal,
        focusSkill,
        personalObjective,
        generatedBy: 'deterministic-fallback',
        days: [
          {
            day: 'D1',
            type: 'Receptive Input',
            title: 'Band 8+ Speaking & Academic Discourse Analysis',
            titleEs: 'Análisis de Discurso Académico para Banda 8+',
            time: '10–12 min',
            description: `Analyze authentic Part 2 & Part 3 candidate samples showcasing discourse markers and lexical flexibility. Focus: ${focusSkill}.`,
            descriptionEs: `Analiza respuestas reales de Part 2 y 3 identificando marcadores discursivos y flexibilidad léxica. Enfoque: ${skillEs}.`,
            targetCollocations: ['far-reaching ramifications', 'predominant contributing factor', 'a contentious debate', 'markedly distinct'],
            simulatorScenarioPreset: 'IELTS Examiner Part 3 Simulation',
            highlight: 'Note how Band 8.5 speakers buy thinking time with academic discourse hedges.',
            highlightEs: 'Observa cómo los candidatos de Banda 8.5 ganan tiempo para estructurar ideas.',
          },
          {
            day: 'D2',
            type: 'Structural Processing',
            title: 'Complex Inversion & Passive Cleft Sentences',
            titleEs: 'Inversión Gramatical Compleja y Énfasis Cleft',
            time: '12–15 min',
            description: 'Practice high-band grammatical structures: "Not only does it exacerbate...", "What remains paramount is...".',
            descriptionEs: 'Practica estructuras gramaticales de banda alta: "Not only does it exacerbate...", "What remains paramount is...".',
            targetCollocations: ['seldom do we observe', 'it is widely contended that', 'under no circumstances should'],
            simulatorScenarioPreset: 'Grammatical Range Drill',
            highlight: 'Transform 3 standard sentences into inverted academic constructions.',
            highlightEs: 'Transforma 3 oraciones cotidianas en estructuras académicas invertidas.',
          },
          {
            day: 'D3',
            type: 'Async Oral Production',
            title: 'Voice Sprint: IELTS Speaking Part 2 Cue Card',
            titleEs: 'Sprint de Voz: Tarjeta Cue Card IELTS Part 2',
            time: '10–15 min',
            description: 'Speak for a full 2 minutes on an unfamiliar topic cue card with 1 minute prep time.',
            descriptionEs: 'Habla durante 2 minutos continuos sobre un tema asignado con 1 minuto de preparación previa.',
            targetCollocations: ['vividly recollect', 'pivotal turning point', 'profoundly influenced my outlook'],
            simulatorScenarioPreset: 'IELTS Part 2 Long Turn',
            highlight: 'Teacher Ivan calculates speech continuity, pause frequency, and phonological rhythm.',
            highlightEs: 'Teacher Ivan evalúa continuidad de habla, frecuencia de pausas y ritmo fonológico.',
          },
          {
            day: 'D4',
            type: 'Functional Writing Prompt',
            title: 'Task 2 Essay Introduction & Thesis Framing',
            titleEs: 'Introducción y Tesis para Ensayo IELTS Task 2',
            time: '15–20 min',
            description: `Write a compelling Band 8 intro and thesis targeting: "${personalObjective}".`,
            descriptionEs: `Escribe una introducción persuasiva y tesis de Banda 8 enfocada en: "${personalObjective}".`,
            targetCollocations: ['while it is often argued that', 'I firmly maintain that', 'merits rigorous examination'],
            simulatorScenarioPreset: 'IELTS Academic Writing Task 2',
            functionalWritingPrompt: `Write an IELTS Task 2 introduction and topic sentence (75 words) focused on your milestone: "${personalObjective}". State opposing views succinctly and present a clear, nuanced personal stance with 2 advanced cohesive devices.`,
            functionalWritingPromptEs: `Escribe la introducción y tesis para un ensayo IELTS Task 2 de 80–100 palabras enfocado en: "${personalObjective}". Plantea posturas contrarias y define una tesis matizada usando conectores formales.`,
            highlight: 'Examiner-level assessment across Coherence, Lexical Resource, and Grammatical Range.',
            highlightEs: 'Evaluación formal según criterios de Coherencia, Recursos Léxicos y Rango Gramatical.',
          },
          {
            day: 'D5',
            type: 'Weekly Closure',
            title: 'Full IELTS Speaking Part 3 Mock with Emma',
            titleEs: 'Simulacro Completo IELTS Speaking Part 3',
            time: '10–15 min',
            description: 'Abstract debate on global socioeconomic trends with rapid follow-up probing questions.',
            descriptionEs: 'Debate abstracto sobre tendencias socioeconómicas con preguntas inquisitivas en tiempo real.',
            targetCollocations: ['inextricably linked', 'speculative projection', 'substantiate this claim'],
            simulatorScenarioPreset: 'IELTS Speaking Part 3 Deep Dive',
            highlight: 'Receive full CEFR/IELTS Band estimate (e.g. 6.5, 7.0, 7.5) with target correction notes.',
            highlightEs: 'Recibe tu estimación de banda IELTS con reporte pedagógico para Teacher Ivan.',
          },
        ],
      });

    case 'Business & Executive English':
      return finalize({
        targetLevel,
        primaryGoal,
        focusSkill,
        personalObjective,
        generatedBy: 'deterministic-fallback',
        days: [
          {
            day: 'D1',
            type: 'Receptive Input',
            title: 'Boardroom Negotiations & Diplomatic Pushback',
            titleEs: 'Negociaciones Ejecutivas y Objeción Diplomática',
            time: '10–12 min',
            description: `Deconstruct C-suite negotiations analyzing tactful disagreements and stakeholder alignment. Focus: ${focusSkill}.`,
            descriptionEs: `Analiza negociaciones a nivel directivo estudiando desacuerdos corteses y alineación de socios. Enfoque: ${skillEs}.`,
            targetCollocations: ['strategic imperatives', 'manage stakeholder expectations', 'commercial viability', 'synergistic alignment'],
            simulatorScenarioPreset: 'Executive Board Meeting',
            highlight: 'Spot 4 modal hedges used to assert authority diplomatically.',
            highlightEs: 'Identifica 4 giros modales para ejercer autoridad con diplomacia y firmeza.',
          },
          {
            day: 'D2',
            type: 'Structural Processing',
            title: 'Diplomatic Rephrasing & Persuasive Framing',
            titleEs: 'Reformulación Diplomática y Enfoque Persuasivo',
            time: '12–15 min',
            description: 'Convert blunt Spanish-to-English literal expressions into polite, persuasive executive idiom.',
            descriptionEs: 'Convierte expresiones literales directas en modismos ejecutivos persuasivos y profesionales.',
            targetCollocations: ['with all due respect, looking at the data', 'I see merit in your proposal, however', 'our primary concern centers around'],
            simulatorScenarioPreset: 'Budget Negotiation & Trade-Offs',
            highlight: 'Reframe 3 direct objections into executive consensus-building statements.',
            highlightEs: 'Reformula 3 objeciones directas en propuestas de consenso corporativo.',
          },
          {
            day: 'D3',
            type: 'Async Oral Production',
            title: 'Voice Sprint: Delivering Quarterly OKRs & Pushback',
            titleEs: 'Sprint de Voz: Presentación de OKRs y Presupuesto',
            time: '10–15 min',
            description: 'Deliver a concise 2-minute oral executive briefing on project milestones and budget requests.',
            descriptionEs: 'Realiza una presentación ejecutiva concisa de 2 minutos sobre hitos de proyecto y solicitudes presupuestarias.',
            targetCollocations: ['deliverables on track', 'mitigating supply chain headwinds', 'capital allocation strategy'],
            simulatorScenarioPreset: 'Executive Status Briefing',
            highlight: 'Teacher Ivan evaluates cadence, executive poise, and vocal projection.',
            highlightEs: 'Teacher Ivan evalúa tu cadencia de voz, porte ejecutivo y proyección oral.',
          },
          {
            day: 'D4',
            type: 'Functional Writing Prompt',
            title: 'High-Stakes Client Proposal / Escalation Memo',
            titleEs: 'Memorándum Ejecutivo de Propuesta a Clientes',
            time: '15–20 min',
            description: `Draft an executive memo directly addressing your target: "${personalObjective}".`,
            descriptionEs: `Redacta un memorándum formal orientado a tu objetivo: "${personalObjective}".`,
            targetCollocations: ['action items and next steps', 'mitigating operational risk', 'mutual strategic benefit'],
            simulatorScenarioPreset: 'Executive Stakeholder Escalation',
            functionalWritingPrompt: `Write a 120-word executive briefing memo addressing your personal goal: "${personalObjective}". Outline the primary business challenge, propose a two-phase action roadmap, and define 2 key performance metrics with corporate collocations.`,
            functionalWritingPromptEs: `Redacta un memorándum ejecutivo de 80–120 palabras enfocado en: "${personalObjective}". Define el desafío comercial principal, propón un plan de acción de 2 fases y 2 métricas clave con colocaciones corporativas.`,
            highlight: 'Feedback focused on conciseness, diplomatic tone, and corporate credibility.',
            highlightEs: 'Retroalimentación centrada en concisión, tono diplomático y credibilidad ejecutiva.',
          },
          {
            day: 'D5',
            type: 'Weekly Closure',
            title: 'Live Boardroom Defense with Tutor Emma',
            titleEs: 'Defensa de Directorio en Vivo con Tutora Emma',
            time: '10–15 min',
            description: 'Present your proposal to an AI investor board that challenges your pricing assumptions.',
            descriptionEs: 'Presenta tu propuesta comercial a un directorio con IA que cuestionará tus supuestos de costos.',
            targetCollocations: ['return on investment', 'mitigating enterprise exposure', 'scale operations sustainably'],
            simulatorScenarioPreset: 'Venture Pitch & Cross-Examination',
            highlight: 'Generate your weekly Executive Fluency & WPM Speech Velocity scorecard.',
            highlightEs: 'Genera tu reporte de fluidez ejecutiva y velocidad WPM para Teacher Ivan.',
          },
        ],
      });

    case 'Daily Conversational Fluency':
    default:
      return finalize({
        targetLevel,
        primaryGoal: primaryGoal || 'Daily Conversational Fluency',
        focusSkill,
        personalObjective,
        generatedBy: 'deterministic-fallback',
        days: [
          {
            day: 'D1',
            type: 'Receptive Input',
            title: 'Spontaneous Idiomatic Chunks & Connected Speech',
            titleEs: 'Expresiones Idiomáticas Cotidianas y Habla Conectada',
            time: '10–12 min',
            description: `Analyze authentic native conversational exchanges featuring contractions, elision, and small talk flow. Focus: ${focusSkill}.`,
            descriptionEs: `Analiza conversaciones nativas reales con contracciones, elisiones y fluidez de charla casual. Enfoque: ${skillEs}.`,
            targetCollocations: ['catch up with', 'hit the ground running', 'make ends meet', 'keep an eye on'],
            simulatorScenarioPreset: 'Coffee Shop Small Talk & Culture',
            highlight: 'Notice 3 instances where consonants link smoothly across word boundaries.',
            highlightEs: 'Nota 3 instancias donde las consonantes se enlazan fluidamente entre palabras.',
          },
          {
            day: 'D2',
            type: 'Structural Processing',
            title: 'Conversational Echo Questions & Storytelling Flow',
            titleEs: 'Preguntas Eco y Fluidez al Contar Anécdotas',
            time: '12–15 min',
            description: 'Learn to narrate personal anecdotes with engaging transition markers ("Guess what happened next...", "Out of nowhere...").',
            descriptionEs: 'Aprende a relatar anécdotas personales usando marcadores cautivadores ("Guess what happened next...", "Out of nowhere...").',
            targetCollocations: ['out of the blue', 'to make matters worse', 'it turns out that'],
            simulatorScenarioPreset: 'Casual Dinner Party Storytelling',
            highlight: 'Practice 3 response tags to keep conversations alive effortlessly.',
            highlightEs: 'Practica 3 muletillas y tags naturales para mantener viva la conversación.',
          },
          {
            day: 'D3',
            type: 'Async Oral Production',
            title: 'Voice Sprint: "A Day That Changed My Perspective"',
            titleEs: 'Sprint de Voz: "Un Día que Cambió mi Perspectiva"',
            time: '10–15 min',
            description: 'Send a natural 90-second voice note telling a personal story with emotion and descriptive vocabulary.',
            descriptionEs: 'Envía una nota de voz de 90 segundos relatando una vivencia personal con emoción y vocabulario descriptivo.',
            targetCollocations: ['unforgettable experience', 'completely caught off guard', 'looking back on it now'],
            simulatorScenarioPreset: 'Weekend Travel Experience',
            highlight: 'Receive feedback on intonation patterns, word stress, and pronunciation.',
            highlightEs: 'Recibe feedback personalizado de entonación, acentuación y pronunciación.',
          },
          {
            day: 'D4',
            type: 'Functional Writing Prompt',
            title: 'Casual Digital Messaging & Personal Reflection',
            titleEs: 'Mensajería Casual y Reflexión Personal',
            time: '15–20 min',
            description: `Write a natural conversational text/email reflecting your goal: "${personalObjective}".`,
            descriptionEs: `Escribe un mensaje natural e informal alineado a tu meta: "${personalObjective}".`,
            targetCollocations: ['let me know how it goes', 'been meaning to tell you', 'catch you later'],
            simulatorScenarioPreset: 'Planning a Trip with Friends',
            functionalWritingPrompt: `Write a 100-word warm, conversational message to a native-speaking friend or colleague sharing your exciting objective: "${personalObjective}". Use at least 2 phrasal verbs, 1 idiomatic expression, and natural informal transitions.`,
            functionalWritingPromptEs: `Escribe un mensaje informal y cercano de 80–120 palabras a un amigo angloparlante compartiendo tu meta: "${personalObjective}". Usa al menos 2 phrasal verbs, 1 modismo natural y transiciones casuales.`,
            highlight: 'Teacher Ivan checks naturalness, tone consistency, and slang appropriateness.',
            highlightEs: 'Teacher Ivan revisa naturalidad, coherencia de tono y uso adecuado de modismos.',
          },
          {
            day: 'D5',
            type: 'Weekly Closure',
            title: 'Free-Flowing Voice Chat with Emma',
            titleEs: 'Conversación Oral Fluida en Vivo con Emma',
            time: '10–15 min',
            description: 'An unstructured, real-time voice chat covering hobbies, aspirations, and current events.',
            descriptionEs: 'Una charla de voz en tiempo real sin guion sobre pasatiempos, aspiraciones y eventos actuales.',
            targetCollocations: ['can you imagine', 'from my perspective', 'to tell you the truth'],
            simulatorScenarioPreset: 'Casual Walk & Talk Conversation',
            highlight: 'Celebrate your 5-day streak and review your updated CEFR proficiency level.',
            highlightEs: 'Celebra tu racha de 5 días y genera tu reporte pedagógico para Teacher Ivan.',
          },
        ],
      });
  }
}

/**
 * Generates an AI-tailored 5-Day Micro-Learning Sprint using Gemini
 * (gemini-3.5-flash-lite -> gemini-3.1-flash-lite -> gemini-3.8-flash), with an instant deterministic
 * fallback so the platform never fails.
 */
export async function generateWeeklySprint(
  goals: LearningGoals,
  planTier: StudentPlan = 'free'
): Promise<GeneratedSprint> {
  const rawApiKey = process.env.GEMINI_API_KEY;
  const apiKey = rawApiKey ? rawApiKey.trim() : '';

  // If no API key is available, return deterministic sprint immediately
  if (!apiKey || apiKey === '' || apiKey === 'your_gemini_api_key_here') {
    return getDeterministicSprint(goals, planTier);
  }

  const CANDIDATE_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
  const ai = new GoogleGenAI({ apiKey });

  const safeTargetLevel = sanitizeInput(goals.targetLevel, 20) || 'B1';
  const safePrimaryGoal = sanitizeInput(goals.primaryGoal, 80) || 'Daily Conversational Fluency';
  const safeFocusSkill = sanitizeInput(goals.focusSkill, 80) || 'Speaking Fluency & Pronunciation';
  const safePersonalObjective = sanitizeInput(goals.personalObjective, 400);

  const studentContext = wrapStudentInput(
    `- Target CEFR Level: ${safeTargetLevel}\n- Primary Learning Goal: ${safePrimaryGoal}\n- Priority Focus Skill: ${safeFocusSkill}\n- Specific Personal Objective: "${safePersonalObjective}"`,
    'student_input'
  );

  const prompt = `You are Teacher Ivan, a world-class bilingual English tutor.
A student has completed their onboarding profile and requires a personalized 5-Day Micro-Learning Sprint (D1 to D5).
Generate both English and Spanish translations for titles, descriptions, writing prompts, and highlights so bilingual UI switches flawlessly.

${SYSTEM_GUARDRAILS}

STUDENT PROFILE DATA:
${studentContext}

Generate a 5-day sprint strictly in JSON format conforming to this exact structure:
{
  "days": [
    {
      "day": "D1",
      "type": "Receptive Input",
      "title": "string in English",
      "titleEs": "string in Spanish",
      "time": "10–12 min",
      "description": "string in English",
      "descriptionEs": "string in Spanish",
      "targetCollocations": ["collocation 1", "collocation 2", "collocation 3", "collocation 4"],
      "simulatorScenarioPreset": "string (name of matching roleplay scenario)",
      "highlight": "string in English",
      "highlightEs": "string in Spanish"
    },
    {
      "day": "D2",
      "type": "Structural Processing",
      "title": "string in English",
      "titleEs": "string in Spanish",
      "time": "12–15 min",
      "description": "string in English",
      "descriptionEs": "string in Spanish",
      "targetCollocations": ["collocation 1", "collocation 2", "collocation 3"],
      "simulatorScenarioPreset": "string",
      "highlight": "string in English",
      "highlightEs": "string in Spanish"
    },
    {
      "day": "D3",
      "type": "Async Oral Production",
      "title": "string in English",
      "titleEs": "string in Spanish",
      "time": "10–15 min",
      "description": "string in English",
      "descriptionEs": "string in Spanish",
      "targetCollocations": ["collocation 1", "collocation 2", "collocation 3"],
      "simulatorScenarioPreset": "string",
      "highlight": "string in English",
      "highlightEs": "string in Spanish"
    },
    {
      "day": "D4",
      "type": "Functional Writing Prompt",
      "title": "string in English",
      "titleEs": "string in Spanish",
      "time": "15–20 min",
      "description": "string in English",
      "descriptionEs": "string in Spanish",
      "targetCollocations": ["collocation 1", "collocation 2", "collocation 3"],
      "simulatorScenarioPreset": "string",
      "functionalWritingPrompt": "A detailed 80-120 word writing prompt in English explicitly mentioning and targeting: '${safePersonalObjective}'",
      "functionalWritingPromptEs": "Consigna detallada de escritura de 80-120 palabras en español mencionando explícitamente y enfocada en: '${safePersonalObjective}'",
      "highlight": "string in English",
      "highlightEs": "string in Spanish"
    },
    {
      "day": "D5",
      "type": "Weekly Closure",
      "title": "string in English",
      "titleEs": "string in Spanish",
      "time": "10–15 min",
      "description": "string in English",
      "descriptionEs": "string in Spanish",
      "targetCollocations": ["collocation 1", "collocation 2", "collocation 3"],
      "simulatorScenarioPreset": "string",
      "highlight": "string in English",
      "highlightEs": "string in Spanish"
    }
  ]
}

CRITICAL RULES:
1. Return ONLY valid JSON, with NO surrounding markdown or commentary.
2. Ensure Day 4 functionalWritingPrompt and functionalWritingPromptEs are deeply tailored to: "${safePersonalObjective}".
3. Keep collocations high-frequency, natural, and directly applicable to "${safePrimaryGoal}".`;

  for (const model of CANDIDATE_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          temperature: 0.4,
          responseMimeType: 'application/json',
          maxOutputTokens: 2048,
        },
      });

      const text = response.text?.trim() || '';
      if (!text) continue;

      // Clean potential markdown fences
      const cleanJson = text.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/, '');
      const parsed = JSON.parse(cleanJson);

      if (parsed && Array.isArray(parsed.days) && parsed.days.length === 5) {
        return enrichSprintWithCefrStandards(
          {
            targetLevel: goals.targetLevel,
            primaryGoal: goals.primaryGoal,
            focusSkill: goals.focusSkill,
            personalObjective: goals.personalObjective,
            days: parsed.days,
            generatedBy: 'gemini',
            modelUsed: model,
          },
          goals,
          planTier
        );
      }
    } catch (err) {
      console.warn(`[CurriculumGenerator] Model ${model} failed:`, err instanceof Error ? err.message : err);
    }
  }

  // Graceful deterministic fallback
  console.info('[CurriculumGenerator] Returning deterministic fallback sprint');
  return getDeterministicSprint(goals, planTier);
}

// =========================================================================
// ON-DEMAND CUSTOM RESOURCE GENERATOR (For Essential 300 BOB, Pro & Exec)
// =========================================================================

export type ResourceType =
  | 'article_collocations'
  | 'dialogue_script'
  | 'vocab_phrasal_deck'
  | 'worksheet';

export interface CustomResourceRequest {
  topic: string;
  targetLevel?: string;
  resourceType?: ResourceType;
  studentGoal?: string;
}

export interface CustomResourceResult {
  id: string;
  topic: string;
  targetLevel: string;
  resourceType: ResourceType;
  title: string;
  titleEs: string;
  content: string;
  collocations: Array<{
    term: string;
    phonetic?: string;
    definitionEn: string;
    definitionEs: string;
    example: string;
  }>;
  comprehensionChecks: Array<{
    question: string;
    questionEs: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }>;
  practiceTip: string;
  practiceTipEs: string;
  generatedBy: 'gemini' | 'deterministic-fallback';
  createdAt: string;
}

export function getDeterministicCustomResource(req: CustomResourceRequest): CustomResourceResult {
  const topic = (req.topic || 'Professional Communication').trim();
  const level = req.targetLevel || 'B2';
  const type: ResourceType = req.resourceType || 'article_collocations';
  const id = `res_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  if (type === 'dialogue_script') {
    return {
      id,
      topic,
      targetLevel: level,
      resourceType: type,
      title: `Active Speaking Simulation: ${topic}`,
      titleEs: `Simulación Activa de Conversación: ${topic}`,
      content: `[Scenario: High-stakes dialogue practicing direct communication and fluent turn-taking]\n\n` +
        `Teacher Ivan: "Thanks for taking the time to sync today. Regarding our focus on ${topic}, where do you see the biggest challenge right now?"\n\n` +
        `Student: "To be completely candid, my main hurdle is formulating spontaneous arguments without pausing to translate from Spanish."\n\n` +
        `Teacher Ivan: "That's completely natural. The key is leaning into modular sentence stems rather than building every clause from scratch. How would you pitch your core idea in 30 seconds?"\n\n` +
        `Student: "If I had to distill it, the primary advantage is accelerating execution while eliminating unnecessary friction across the entire workflow."\n\n` +
        `Teacher Ivan: "Spot on! That phrasing — 'accelerating execution while eliminating friction' — sounds crisp, authoritative, and native."`,
      collocations: [
        {
          term: 'to be completely candid',
          phonetic: '/tə biː kəmˈpliːtli ˈkændɪd/',
          definitionEn: 'Speaking honestly and directly without sugarcoating',
          definitionEs: 'Para ser completamente sincero/directo',
          example: 'To be completely candid, our deadline is extremely tight.',
        },
        {
          term: 'distill the core idea',
          phonetic: '/dɪˈstɪl ðə kɔːr aɪˈdɪə/',
          definitionEn: 'To extract the essential meaning or key message',
          definitionEs: 'Sintetizar la idea central',
          example: 'Can you distill the core idea into one elevator pitch?',
        },
        {
          term: 'eliminate friction',
          phonetic: '/ɪˈlɪmɪneɪt ˈfrɪkʃən/',
          definitionEn: 'To remove obstacles, delays, or misunderstandings',
          definitionEs: 'Eliminar fricciones o trabas',
          example: 'Clear documentation helps eliminate friction between teams.',
        },
      ],
      comprehensionChecks: [
        {
          question: 'What does "to be completely candid" signal in professional discourse?',
          questionEs: '¿Qué señala "to be completely candid" en una conversación profesional?',
          options: ['An apology for a mistake', 'A direct, honest perspective', 'An intention to quit', 'A request for permission'],
          correctIndex: 1,
          explanation: '"To be candid" establishes high trust and transparent communication.',
        },
        {
          question: 'Which collocation best replaces "make things faster without problems"?',
          questionEs: '¿Qué colocación reemplaza mejor "hacer las cosas más rápido sin problemas"?',
          options: ['Do fast without pain', 'Accelerate execution while eliminating friction', 'Run quick with zero trouble', 'Hurry up cleanly'],
          correctIndex: 1,
          explanation: 'It uses formal, high-impact executive vocabulary.',
        },
        {
          question: 'How should the student practice this dialogue with the 24/7 Voice Lab?',
          questionEs: '¿Cómo debería el estudiante practicar este diálogo en el Laboratorio de Voz?',
          options: ['Reading silently', 'Speaking aloud focusing on rhythm and pitch', 'Writing it 10 times', 'Translating each word'],
          correctIndex: 1,
          explanation: 'Active vocal production builds oral reflexes and muscle memory.',
        },
      ],
      practiceTip: 'Read the dialogue out loud with Emma or Teacher Ivan in the Voice Lab, matching the intonation of each question.',
      practiceTipEs: 'Lee el diálogo en voz alta con Emma o Teacher Ivan en el Laboratorio de Voz, imitando la entonación natural de cada frase.',
      generatedBy: 'deterministic-fallback',
      createdAt: new Date().toISOString(),
    };
  }

  if (type === 'vocab_phrasal_deck') {
    return {
      id,
      topic,
      targetLevel: level,
      resourceType: type,
      title: `High-Frequency Phrasal & Idiom Deck: ${topic}`,
      titleEs: `Baraja de Phrasal Verbs y Colocaciones: ${topic}`,
      content: `Targeted vocabulary deck engineered for ${level} fluency in the context of "${topic}". Focus on combining these seamlessly into spontaneous speech.`,
      collocations: [
        {
          term: 'drill down into',
          phonetic: '/drɪl daʊn ˈɪntuː/',
          definitionEn: 'To examine or analyze something in deeper detail',
          definitionEs: 'Profundizar en un análisis o detalle',
          example: 'Let’s drill down into the conversion metrics before finalizing.',
        },
        {
          term: 'bridge the gap',
          phonetic: '/brɪdʒ ðə ɡæp/',
          definitionEn: 'To connect or reconcile two differing perspectives or states',
          definitionEs: 'Cerrar la brecha o acortar distancias',
          example: 'Our Bicronic Method bridges the gap between passive study and active fluency.',
        },
        {
          term: 'pave the way for',
          phonetic: '/peɪv ðə weɪ fɔːr/',
          definitionEn: 'To create favorable conditions for future success',
          definitionEs: 'Allanar el camino para algo nuevo',
          example: 'Daily oral practice paves the way for effortless speaking.',
        },
      ],
      comprehensionChecks: [
        {
          question: 'If you want to investigate a bottleneck thoroughly, you:',
          questionEs: 'Si quieres investigar un cuello de botella a fondo, tú:',
          options: ['Drill down into it', 'Look over it lightly', 'Back away from it', 'Brush off it'],
          correctIndex: 0,
          explanation: '"Drill down into" signifies in-depth investigation.',
        },
        {
          question: 'What does "bridge the gap" mean in a learning context?',
          questionEs: '¿Qué significa "bridge the gap" en un contexto de aprendizaje?',
          options: ['Build a physical bridge', 'Overcome the divide between knowledge and practice', 'Stop studying', 'Memorize grammar rules'],
          correctIndex: 1,
          explanation: 'It means connecting theoretical knowledge with real-time performance.',
        },
        {
          question: 'Select the correct sentence using "pave the way":',
          questionEs: 'Selecciona la oración correcta usando "pave the way":',
          options: [
            'This breakthrough will pave the way for international contracts.',
            'He paved the way by walking on the grass.',
            'Pave the way your coffee please.',
            'The way was paved to the door.',
          ],
          correctIndex: 0,
          explanation: 'It figuratively describes opening doors for future achievements.',
        },
      ],
      practiceTip: 'Create 2 personalized sentences for each collocation applying them directly to your work or daily life.',
      practiceTipEs: 'Crea 2 oraciones personalizadas para cada término aplicándolas directamente a tu trabajo o vida diaria.',
      generatedBy: 'deterministic-fallback',
      createdAt: new Date().toISOString(),
    };
  }

  if (type === 'worksheet') {
    return {
      id,
      topic,
      targetLevel: level,
      resourceType: type,
      title: `Natural Error-Correction Worksheet: ${topic}`,
      titleEs: `Ficha de Corrección Natural: ${topic}`,
      content: `Printable and interactive diagnostic worksheet targeting common interference errors made by Spanish speakers when discussing "${topic}".`,
      collocations: [
        {
          term: 'depend on (NOT depend of)',
          phonetic: '/dɪˈpɛnd ɒn/',
          definitionEn: 'Preposition rule: things depend ON something, never of',
          definitionEs: 'Depender DE en español se traduce como depend ON en inglés',
          example: 'Our promotion depends on our spoken performance.',
        },
        {
          term: 'make a decision (NOT take a decision)',
          phonetic: '/meɪk ə dɪˈsɪʒən/',
          definitionEn: 'Collocation rule: English speakers MAKE decisions',
          definitionEs: 'Tomar una decisión se dice MAKE a decision (nunca take)',
          example: 'We need to make a firm decision before Friday.',
        },
        {
          term: 'explain to someone (NOT explain someone)',
          phonetic: '/ɪkˈspleɪn tuː/',
          definitionEn: 'Preposition requirement: explain requires "to" before the person',
          definitionEs: 'Explicar a alguien requiere la preposición "to"',
          example: 'Could you explain the process to me again?',
        },
      ],
      comprehensionChecks: [
        {
          question: 'Which sentence is grammatically natural in English?',
          questionEs: '¿Cuál oración es gramaticalmente natural en inglés?',
          options: [
            'It depends of the budget.',
            'It depends on the budget.',
            'It depends at the budget.',
            'It depends from the budget.',
          ],
          correctIndex: 1,
          explanation: 'Always use "depend on".',
        },
        {
          question: 'Choose the correct business collocation:',
          questionEs: 'Elige la colocación profesional correcta:',
          options: ['We took an important decision.', 'We made an important decision.', 'We did a decision.', 'We gave a decision.'],
          correctIndex: 1,
          explanation: 'In English we "make" decisions, proposals, and mistakes.',
        },
        {
          question: 'Identify the error: "He explained me the whole system."',
          questionEs: 'Identifica el error: "He explained me the whole system."',
          options: [
            'System is misspelled',
            'Needs "to": "He explained to me the whole system"',
            'Explained must be explain',
            'No error',
          ],
          correctIndex: 1,
          explanation: 'Explain must be followed by "to [person]".',
        },
      ],
      practiceTip: 'Print this low-ink sheet using the "Print Worksheet" button below or record yourself practicing each corrected sentence in the Voice Lab.',
      practiceTipEs: 'Imprime esta ficha usando el botón "Imprimir Ficha" abajo o grábate reformulando cada oración corregida en el Laboratorio de Voz.',
      generatedBy: 'deterministic-fallback',
      createdAt: new Date().toISOString(),
    };
  }

  // Default: article_collocations
  return {
    id,
    topic,
    targetLevel: level,
    resourceType: type,
    title: `Mastery Passage & Collocations: ${topic}`,
    titleEs: `Artículo de Dominio y Colocaciones: ${topic}`,
    content: `When navigating complex situations in "${topic}", spoken fluency hinges on rapid structural assembly rather than exhaustive vocabulary memorization. In high-stakes meetings or cross-border technical dialogues, professionals who articulate their viewpoints concisely consistently outperform those who hesitate while searching for individual words.\n\n` +
      `By anchoring your speech around proven collocations, you sidestep cognitive overload and deliver your insights with natural confidence. As you read this passage, pay close attention to how rhythmic phrasing and deliberate pauses create authority and trust.`,
    collocations: [
      {
        term: 'hinges on',
        phonetic: '/ˈhɪndʒɪz ɒn/',
        definitionEn: 'Depends completely on a central factor',
        definitionEs: 'Depende decisivamente de un factor central',
        example: 'Our team’s success hinges on real-time collaboration.',
      },
      {
        term: 'articulate viewpoints concisely',
        phonetic: '/ɑːrˈtɪkjʊleɪt ˈvjuːpɔɪnts kənˈsaɪsli/',
        definitionEn: 'To express opinions clearly using few, well-chosen words',
        definitionEs: 'Articular puntos de vista de manera concisa y clara',
        example: 'He articulated his viewpoints concisely during the presentation.',
      },
      {
        term: 'cognitive overload',
        phonetic: '/ˈkɒɡnɪtɪv ˈoʊvərloʊd/',
        definitionEn: 'Mental exhaustion caused by too much simultaneous processing',
        definitionEs: 'Sobrecarga mental por exceso de procesamiento',
        example: 'Memorizing collocations prevents cognitive overload when speaking.',
      },
    ],
    comprehensionChecks: [
      {
        question: 'According to the passage, what does spoken fluency primarily hinge on?',
        questionEs: 'Según el texto, ¿de qué depende principalmente la fluidez hablada?',
        options: [
          'Memorizing entire dictionaries',
          'Rapid structural assembly and modular phrasing',
          'Speaking as fast as humanly possible',
          'Avoiding talking to native speakers',
        ],
        correctIndex: 1,
        explanation: 'Fluency is built on assembling structures rapidly without overthinking.',
      },
      {
        question: 'What is the primary benefit of anchoring your speech around collocations?',
        questionEs: '¿Cuál es el beneficio principal de anclar tu habla en colocaciones?',
        options: [
          'It eliminates cognitive overload',
          'It replaces the need to practice',
          'It changes your accent to British',
          'It avoids grammar entirely',
        ],
        correctIndex: 0,
        explanation: 'Collocations automate phrase construction, freeing mental bandwidth.',
      },
      {
        question: 'What does "to articulate viewpoints concisely" mean?',
        questionEs: '¿Qué significa "to articulate viewpoints concisely"?',
        options: [
          'To speak loudly and aggressively',
          'To express ideas clearly and without rambling',
          'To write long academic papers',
          'To stay quiet in meetings',
        ],
        correctIndex: 1,
        explanation: 'It denotes speaking with clarity, brevity, and authority.',
      },
    ],
    practiceTip: 'Click any collocation to listen to native pronunciation, then challenge yourself to summarize this passage in 3 spoken sentences.',
    practiceTipEs: 'Haz clic en cualquier colocación para escuchar su pronunciación nativa, luego resume el texto en 3 oraciones habladas.',
    generatedBy: 'deterministic-fallback',
    createdAt: new Date().toISOString(),
  };
}

export async function generateCustomResource(req: CustomResourceRequest): Promise<CustomResourceResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return getDeterministicCustomResource(req);
  }

  const CANDIDATE_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
  const ai = new GoogleGenAI({ apiKey });

  const safeTopic = sanitizeInput(req.topic, 300);
  const safeTargetLevel = sanitizeInput(req.targetLevel, 20) || 'B2';
  const safeResourceType = sanitizeInput(req.resourceType, 50) || 'article_collocations';
  const safeStudentGoal = sanitizeInput(req.studentGoal, 300) || 'Spoken English Mastery';

  const requestContext = wrapStudentInput(
    `- Topic / Situation: "${safeTopic}"\n- Target CEFR Level: ${safeTargetLevel}\n- Resource Type: ${safeResourceType}\n- Student Learning Objective: "${safeStudentGoal}"`,
    'student_input'
  );

  const prompt = `You are Teacher Ivan, an elite bilingual English tutor and curriculum designer.
Generate an on-demand, highly engaging custom learning resource tailored to the student's request.

${SYSTEM_GUARDRAILS}

STUDENT REQUEST PARAMETERS:
${requestContext}

OUTPUT SCHEMA (Return strictly JSON):
{
  "title": "string in English (punchy, motivational)",
  "titleEs": "string in Spanish",
  "content": "Rich string content formatted with markdown for paragraph breaks. If article: 180-250 words engaging passage. If dialogue: 6-8 turn realistic conversation. If deck: intro and context. If worksheet: 5 clear error cases with context.",
  "collocations": [
    {
      "term": "string (high-frequency phrase or phrasal verb)",
      "phonetic": "string (IPA phonetic transcription)",
      "definitionEn": "string in English",
      "definitionEs": "string in Spanish",
      "example": "string (realistic sentence using the collocation)"
    }
  ],
  "comprehensionChecks": [
    {
      "question": "string in English",
      "questionEs": "string in Spanish",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0,
      "explanation": "string explaining why the answer is correct"
    }
  ],
  "practiceTip": "A concrete 1-sentence action item for the student to practice in Teacher Ivan's 24/7 Voice Lab",
  "practiceTipEs": "Consejo práctico en español de 1 oración para practicar en el Laboratorio de Voz 24/7"
}

CRITICAL CONSTRAINTS:
1. Provide exactly 3 collocations and exactly 3 comprehension checks.
2. Return ONLY valid JSON with zero surrounding commentary or backticks.
3. Keep the tone encouraging, direct, and professional.`;

  for (const model of CANDIDATE_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          temperature: 0.4,
          responseMimeType: 'application/json',
          maxOutputTokens: 2048,
        },
      });

      const text = response.text?.trim() || '';
      if (!text) continue;

      const cleanJson = text.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/, '');
      const parsed = JSON.parse(cleanJson);

      if (parsed && parsed.title && parsed.content && Array.isArray(parsed.collocations)) {
        return {
          id: `res_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          topic: req.topic,
          targetLevel: req.targetLevel || 'B2',
          resourceType: req.resourceType || 'article_collocations',
          title: parsed.title,
          titleEs: parsed.titleEs || parsed.title,
          content: parsed.content,
          collocations: parsed.collocations,
          comprehensionChecks: parsed.comprehensionChecks || [],
          practiceTip: parsed.practiceTip || 'Practice this aloud in the Voice Lab.',
          practiceTipEs: parsed.practiceTipEs || 'Practica esto en voz alta en el Laboratorio de Voz.',
          generatedBy: 'gemini',
          createdAt: new Date().toISOString(),
        };
      }
    } catch (err) {
      console.warn(`[CustomResourceGenerator] Model ${model} failed:`, err instanceof Error ? err.message : err);
    }
  }

  return getDeterministicCustomResource(req);
}


// =========================================================================
// CUSTOM LESSON GENERATOR & PRINTABLE WORKSHEETS (CEFR A1-C1 STANDARDIZED)
// =========================================================================

export interface CustomLessonRequest {
  topic: string;
  cefrLevel?: string;
  learningGoal?: string;
  focusSkill?: string;
  contextNotes?: string;
  studentObjective?: string;
}

export interface LessonVocabItem {
  term: string;
  phonetic?: string;
  partOfSpeech: string;
  definitionEn: string;
  definitionEs: string;
  example: string;
}

export interface LessonExerciseItem {
  id: string;
  type: 'fill_blank' | 'error_correction' | 'multiple_choice' | 'sentence_upgrade';
  promptEn: string;
  promptEs: string;
  options?: string[];
  answer: string;
  explanationEn: string;
  explanationEs: string;
}

export interface GeneratedCustomLesson {
  id: string;
  topic: string;
  cefrBand: CefrBand;
  cefrCode: string;
  focusSkill: string;
  learningGoal: string;
  canDoEn: string;
  canDoEs: string;
  titleEn: string;
  titleEs: string;
  warmUpContextEn: string;
  warmUpContextEs: string;
  targetVocabulary: LessonVocabItem[];
  grammarSpotlight: {
    titleEn: string;
    titleEs: string;
    explanationEn: string;
    explanationEs: string;
    examples: string[];
  };
  guidedExercises: LessonExerciseItem[];
  productionPrompts: {
    speakingPromptEn: string;
    speakingPromptEs: string;
    writingPromptEn: string;
    writingPromptEs: string;
    voiceScenarioPreset: string;
  };
  teacherTipEn: string;
  teacherTipEs: string;
  generatedBy: 'gemini' | 'deterministic-fallback';
  createdAt: string;
}

export function getDeterministicCustomLesson(req: CustomLessonRequest): GeneratedCustomLesson {
  const topic = (req.topic || 'Professional English Fluency').trim();
  const band = normalizeCefrBand(req.cefrLevel);
  const cefrInfo = CEFR_STANDARDS_MATRIX[band];
  const focusSkill = (req.focusSkill || 'Speaking Fluency & Pronunciation').trim();
  const learningGoal = (req.learningGoal || 'Daily Conversational Fluency').trim();
  const contextNotes = (req.contextNotes || '').trim();
  const studentObjective = (req.studentObjective || topic).trim();
  const id = `lesson_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const notesClauseEn = contextNotes ? ` Context notes: ${contextNotes}.` : '';
  const notesClauseEs = contextNotes ? ` Notas de contexto: ${contextNotes}.` : '';

  const vocabSets: Record<CefrBand, LessonVocabItem[]> = {
    A1: [
      { term: 'on a daily basis', phonetic: '/ɒn ə ˈdeɪli ˈbeɪsɪs/', partOfSpeech: 'phrase', definitionEn: 'Every day or regularly', definitionEs: 'Todos los días / diariamente', example: `I practice ${topic} on a daily basis for 10 minutes.` },
      { term: 'in charge of', phonetic: '/ɪn tʃɑːrdʒ ʌv/', partOfSpeech: 'phrase', definitionEn: 'Responsible for a task or role', definitionEs: 'Encargado de / responsable de', example: 'I am in charge of preparing the weekly report.' },
      { term: 'look forward to', phonetic: '/lʊk ˈfɔːrwərd tuː/', partOfSpeech: 'phrasal verb', definitionEn: 'To feel excited about a future event', definitionEs: 'Esperar con entusiasmo', example: `I look forward to discussing ${topic} with you.` },
      { term: 'take notes', phonetic: '/teɪk noʊts/', partOfSpeech: 'collocation', definitionEn: 'To write down important ideas quickly', definitionEs: 'Tomar apuntes / notas', example: 'I always take notes during our 1-on-1 lesson.' },
      { term: 'step by step', phonetic: '/step baɪ step/', partOfSpeech: 'phrase', definitionEn: 'Gradually in clear stages', definitionEs: 'Paso a paso', example: 'We can review each structure step by step.' },
    ],
    A2: [
      { term: 'figure out', phonetic: '/ˈfɪɡjər aʊt/', partOfSpeech: 'phrasal verb', definitionEn: 'To solve or understand a problem', definitionEs: 'Descifrar / resolver algo', example: `Let us figure out how to explain ${topic} clearly.` },
      { term: 'make progress', phonetic: '/meɪk ˈprɑːɡres/', partOfSpeech: 'collocation', definitionEn: 'To improve steadily over time', definitionEs: 'Progresar / avanzar', example: 'You make fast progress when you speak out loud.' },
      { term: 'keep in mind', phonetic: '/kiːp ɪn maɪnd/', partOfSpeech: 'idiom', definitionEn: 'To remember an important detail', definitionEs: 'Tener en cuenta', example: 'Keep in mind the correct preposition before speaking.' },
      { term: 'catch up on', phonetic: '/kætʃ ʌp ɒn/', partOfSpeech: 'phrasal verb', definitionEn: 'To update yourself on recent tasks', definitionEs: 'Ponerse al día con', example: 'I need to catch up on my vocabulary exercises.' },
      { term: 'as a result', phonetic: '/æz ə rɪˈzʌlt/', partOfSpeech: 'connector', definitionEn: 'Because of something that happened', definitionEs: 'Como resultado / por consiguiente', example: 'She practiced daily; as a result, her confidence grew.' },
    ],
    B1: [
      { term: 'straightforward approach', phonetic: '/ˌstreɪtˈfɔːrwərd əˈproʊtʃ/', partOfSpeech: 'collocation', definitionEn: 'A clear, uncomplicated method', definitionEs: 'Un enfoque directo y claro', example: `Using a straightforward approach helps clarify ${topic}.` },
      { term: 'point out', phonetic: '/pɔɪnt aʊt/', partOfSpeech: 'phrasal verb', definitionEn: 'To highlight an important fact', definitionEs: 'Señalar / destacar', example: 'I would like to point out two advantages of this plan.' },
      { term: 'depend on', phonetic: '/dɪˈpend ɒn/', partOfSpeech: 'collocation', definitionEn: 'To rely upon or be determined by (never depend of)', definitionEs: 'Depender de (siempre con ON)', example: 'Clear answers depend on active listening.' },
      { term: 'build consensus', phonetic: '/bɪld kənˈsensəs/', partOfSpeech: 'collocation', definitionEn: 'To help a team reach shared agreement', definitionEs: 'Lograr consenso / acuerdo', example: `We discussed ${topic} in detail to build consensus.` },
      { term: 'narrow down', phonetic: '/ˈnæroʊ daʊn/', partOfSpeech: 'phrasal verb', definitionEn: 'To reduce options to the best few', definitionEs: 'Reducir opciones / acotar', example: 'Let us narrow down the main priorities for this week.' },
    ],
    B2: [
      { term: 'weigh the trade-offs', phonetic: '/weɪ ðə ˈtreɪd ɔːfs/', partOfSpeech: 'collocation', definitionEn: 'To evaluate pros, cons, and compromises', definitionEs: 'Evaluar ventajas y compromisos', example: `When addressing ${topic}, we must carefully weigh the trade-offs.` },
      { term: 'articulate concisely', phonetic: '/ɑːrˈtɪkjʊleɪt kənˈsaɪsli/', partOfSpeech: 'collocation', definitionEn: 'To express complex thoughts clearly in few words', definitionEs: 'Expresar con precisión y brevedad', example: 'Strong candidates articulate their impact concisely.' },
      { term: 'address the root cause', phonetic: '/əˈdres ðə ruːt kɔːz/', partOfSpeech: 'collocation', definitionEn: 'To solve the underlying source of a problem', definitionEs: 'Atacar la causa raíz', example: 'Rather than patching symptoms, let us address the root cause.' },
      { term: 'gain traction', phonetic: '/ɡeɪn ˈtrækʃən/', partOfSpeech: 'idiom', definitionEn: 'To start succeeding or gaining acceptance', definitionEs: 'Ganar impulso o aceptación', example: `Our initiative on ${topic} is beginning to gain traction.` },
      { term: 'from my perspective', phonetic: '/frʌm maɪ pərˈspektɪv/', partOfSpeech: 'discourse marker', definitionEn: 'Used to introduce a reasoned viewpoint diplomatically', definitionEs: 'Desde mi punto de vista', example: 'From my perspective, early planning prevents bottlenecks.' },
    ],
    C1: [
      { term: 'far-reaching implications', phonetic: '/ˌfɑːrˈriːtʃɪŋ ˌɪmplɪˈkeɪʃənz/', partOfSpeech: 'collocation', definitionEn: 'Deep consequences affecting many areas over time', definitionEs: 'Implicaciones de gran alcance', example: `Decisions around ${topic} carry far-reaching implications.` },
      { term: 'mitigate operational risk', phonetic: '/ˈmɪtɪɡeɪt ˌɑːpəˈreɪʃənəl rɪsk/', partOfSpeech: 'collocation', definitionEn: 'To proactively lower potential execution failures', definitionEs: 'Mitigar riesgos operativos', example: 'Clear contingency protocols mitigate operational risk.' },
      { term: 'decisive turning point', phonetic: '/dɪˈsaɪsɪv ˈtɜːrnɪŋ pɔɪnt/', partOfSpeech: 'collocation', definitionEn: 'A critical moment that changes the outcome', definitionEs: 'Un momento decisivo que cambia el resultado', example: 'That project was a decisive turning point in my career.' },
      { term: 'it stands to reason that', phonetic: '/ɪt stændz tə ˈriːzən ðæt/', partOfSpeech: 'discourse stem', definitionEn: 'It is logical and well-supported to conclude that', definitionEs: 'Es lógico concluir que', example: 'It stands to reason that daily speaking builds automatic reflexes.' },
      { term: 'substantiate a claim', phonetic: '/səbˈstænʃieɪt ə kleɪm/', partOfSpeech: 'collocation', definitionEn: 'To back an argument with verifiable evidence', definitionEs: 'Respaldar un argumento con evidencia', example: 'Always substantiate a claim with concrete examples.' },
    ],
  };

  const vocab = vocabSets[band];
  const primaryGrammar = cefrInfo.coreGrammarFunctions[0];

  const lowerGoal = learningGoal.toLowerCase();
  const voiceScenarioPreset = lowerGoal.includes('interview')
    ? 'job-interview'
    : lowerGoal.includes('scholarship')
    ? 'scholarship-interview'
    : lowerGoal.includes('ielts')
    ? 'ielts-speaking'
    : 'casual-coffee';

  return {
    id,
    topic,
    cefrBand: band,
    cefrCode: `${band}.1`,
    focusSkill,
    learningGoal,
    canDoEn: `${cefrInfo.canDoSpeakingEn} Target context: ${topic}.`,
    canDoEs: `${cefrInfo.canDoSpeakingEs} Contexto aplicado: ${topic}.`,
    titleEn: `${band} Guided Lesson & Worksheet: ${topic}`,
    titleEs: `Lección Guiada y Ficha ${band}: ${topic}`,
    warmUpContextEn: `In this ${band} lesson focused on "${focusSkill}", you will connect ${topic} directly to your objective ("${studentObjective}").${notesClauseEn} Read the target expressions aloud once before completing the worksheet drills.`,
    warmUpContextEs: `En esta lección nivel ${band} enfocada en "${focusSkill}", trabajarás "${topic}" alineado directamente a tu objetivo ("${studentObjective}").${notesClauseEs} Lee las expresiones clave en voz alta antes de resolver los ejercicios.`,
    targetVocabulary: vocab,
    grammarSpotlight: {
      titleEn: `CEFR ${band} Grammar Focus: ${primaryGrammar}`,
      titleEs: `Enfoque Gramatical MCER ${band}: ${primaryGrammar}`,
      explanationEn: `At CEFR ${band}, Spanish speakers gain immediate naturalness when replacing literal word-for-word translation with fixed English structures (${primaryGrammar}) and high-frequency prepositions.`,
      explanationEs: `En el nivel ${band}, ganas naturalidad inmediata cuando reemplazas la traducción literal del español por estructuras propias del inglés (${primaryGrammar}) y preposiciones correctas.`,
      examples: [
        vocab[0].example,
        vocab[1].example,
        band === 'A1' || band === 'A2'
          ? `Instead of "I have 25 years", always say "I am 25 years old."`
          : `Instead of "It depends of the deadline", always say "It depends on the deadline."`,
      ],
    },
    guidedExercises: [
      {
        id: 'ex-1',
        type: 'multiple_choice',
        promptEn: `Choose the most natural CEFR ${band} expression to complete: "To achieve our target in ${topic}, we must ______ carefully."`,
        promptEs: `Elige la expresión más natural nivel ${band} para completar: "To achieve our target in ${topic}, we must ______ carefully."`,
        options: [vocab[0].term, vocab[2].term, 'make a big confusion', 'explain someone fast'],
        answer: vocab[0].term,
        explanationEn: `"${vocab[0].term}" fits both the grammar frame and natural ${band} register.`,
        explanationEs: `"${vocab[0].term}" encaja con la estructura gramatical y el registro natural de nivel ${band}.`,
      },
      {
        id: 'ex-2',
        type: 'error_correction',
        promptEn: 'Fix the common Spanish-to-English interference error: "Our success depends of our daily consistency."',
        promptEs: 'Corrige el error frecuente de traducción literal: "Our success depends of our daily consistency."',
        options: [
          'Our success depends on our daily consistency.',
          'Our success depends in our daily consistency.',
          'Our success depend of our daily consistency.',
          'Our success is depending of daily consistency.',
        ],
        answer: 'Our success depends on our daily consistency.',
        explanationEn: 'In English, "depend" always pairs with "on" (never "of").',
        explanationEs: 'En inglés, el verbo "depend" siempre va seguido de "on" (nunca "of").',
      },
      {
        id: 'ex-3',
        type: 'fill_blank',
        promptEn: `Complete the sentence with the target collocation (${vocab[3].definitionEn.toLowerCase()}): "Before finishing our review of ${topic}, let us ______ key takeaways."`,
        promptEs: `Completa la oración con la colocación clave (${vocab[3].definitionEs.toLowerCase()}): "Before finishing our review of ${topic}, let us ______ key takeaways."`,
        options: [vocab[3].term, vocab[4].term, 'do a decision', 'say to me'],
        answer: vocab[3].term,
        explanationEn: `"${vocab[3].term}" means: ${vocab[3].definitionEn}.`,
        explanationEs: `"${vocab[3].term}" significa: ${vocab[3].definitionEs}.`,
      },
      {
        id: 'ex-4',
        type: 'sentence_upgrade',
        promptEn: `Upgrade this basic sentence for ${topic}: "I think this plan is very good for our results."`,
        promptEs: `Mejora esta oración para llevarla al nivel ${band} en ${topic}: "I think this plan is very good for our results."`,
        options: [
          `From my perspective, this approach helps us ${vocab[1].term} on ${topic}.`,
          `This plan is very, very good for make results.`,
          `I am agree that this plan do well.`,
          `For me, the plan have much good results.`,
        ],
        answer: `From my perspective, this approach helps us ${vocab[1].term} on ${topic}.`,
        explanationEn: 'Using "From my perspective" with strong verbs sounds clearer than vague adjectives.',
        explanationEs: 'Usar "From my perspective" junto a verbos precisos mejora la claridad al hablar.',
      },
      {
        id: 'ex-5',
        type: 'multiple_choice',
        promptEn: `Pick the response that naturally uses "${vocab[2].term}" when discussing ${topic}.`,
        promptEs: `Elige la respuesta que usa "${vocab[2].term}" con naturalidad al hablar de ${topic}.`,
        options: [
          vocab[2].example,
          `I always doing ${vocab[2].term} in ${topic}.`,
          `We are look to ${vocab[2].term} yesterday.`,
          `They have very much ${vocab[2].term} now.`,
        ],
        answer: vocab[2].example,
        explanationEn: `"${vocab[2].term}" means: ${vocab[2].definitionEn}.`,
        explanationEs: `"${vocab[2].term}" significa: ${vocab[2].definitionEs}.`,
      },
    ],
    productionPrompts: {
      speakingPromptEn: `Open the Voice Lab with Teacher Ivan or Emma and speak for 60-90 seconds about "${topic}" using at least 2 expressions from this worksheet (${vocab[0].term}, ${vocab[2].term}).`,
      speakingPromptEs: `Abre el Simulador de Voz con Teacher Ivan o Emma y habla de 60 a 90 segundos sobre "${topic}" usando al menos 2 expresiones de esta ficha (${vocab[0].term}, ${vocab[2].term}).`,
      writingPromptEn: `Write a concise 80-100 word response connecting "${topic}" to your goal ("${studentObjective}"). Include "${vocab[1].term}" and "${vocab[4].term}".`,
      writingPromptEs: `Escribe una respuesta breve de 80 a 100 palabras conectando "${topic}" con tu objetivo ("${studentObjective}"). Incluye "${vocab[1].term}" y "${vocab[4].term}".`,
      voiceScenarioPreset,
    },
    teacherTipEn: `Teacher Ivan Tip: Don't try to translate every Spanish word. Anchor your next Voice Lab answer with "${vocab[0].term}" and speak at a calm, steady pace.`,
    teacherTipEs: `Consejo de Teacher Ivan: No traduzcas palabra por palabra desde el español. Inicia tu respuesta en el Simulador usando "${vocab[0].term}" con un ritmo tranquilo y claro.`,
    generatedBy: 'deterministic-fallback',
    createdAt: new Date().toISOString(),
  };
}

export async function generateCustomLesson(req: CustomLessonRequest): Promise<GeneratedCustomLesson> {
  const rawApiKey = process.env.GEMINI_API_KEY;
  const apiKey = rawApiKey ? rawApiKey.trim() : '';

  if (!apiKey || apiKey === '' || apiKey === 'your_gemini_api_key_here') {
    return getDeterministicCustomLesson(req);
  }

  const band = normalizeCefrBand(req.cefrLevel);
  const cefrInfo = CEFR_STANDARDS_MATRIX[band];
  const CANDIDATE_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
  const ai = new GoogleGenAI({ apiKey });

  const safeTopic = sanitizeInput(req.topic, 260) || 'Everyday Communication';
  const safeGoal = sanitizeInput(req.learningGoal, 140) || 'Daily Conversational Fluency';
  const safeSkill = sanitizeInput(req.focusSkill, 120) || 'Speaking Fluency & Pronunciation';
  const safeNotes = sanitizeInput(req.contextNotes, 300);
  const safeObjective = sanitizeInput(req.studentObjective, 300) || safeTopic;

  const studentContext = wrapStudentInput(
    [
      `- Target CEFR Band: ${band} (${cefrInfo.labelEn})`,
      `- Topic: "${safeTopic}"`,
      `- Primary Learning Goal: ${safeGoal}`,
      `- Focus Skill: ${safeSkill}`,
      `- Student Objective: "${safeObjective}"`,
      safeNotes ? `- Context Notes: "${safeNotes}"` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    'student_input'
  );

  const prompt = `You are Teacher Ivan, an expert bilingual CEFR English curriculum architect.
Create a complete, printable CEFR-${band} structured lesson and interactive worksheet tailored to this student.
Use neutral Latin American Spanish (tuteo: tu, puedes, completa, habla) for all Spanish text.
Write in warm, natural human prose without em dashes, en dashes, curly quotes, bracketed tags, or robotic AI filler words.

${SYSTEM_GUARDRAILS}

STUDENT PARAMETERS:
${studentContext}

OUTPUT STRICT JSON ONLY (no markdown fences):
{
  "cefrCode": "${band}.1",
  "canDoEn": "CEFR Can-Do descriptor tailored to topic",
  "canDoEs": "Descriptor MCER en español neutral",
  "titleEn": "string",
  "titleEs": "string",
  "warmUpContextEn": "80-120 words introducing the lesson",
  "warmUpContextEs": "50-80 palabras en español presentando la lección",
  "targetVocabulary": [
    {
      "term": "string",
      "phonetic": "/IPA/",
      "partOfSpeech": "collocation | phrasal verb | idiom | phrase",
      "definitionEn": "string",
      "definitionEs": "string",
      "example": "natural English sentence using the term"
    }
  ],
  "grammarSpotlight": {
    "titleEn": "string",
    "titleEs": "string",
    "explanationEn": "concise rule targeting Spanish-speaker habits",
    "explanationEs": "explicación clara en español neutral",
    "examples": ["example 1", "example 2", "example 3"]
  },
  "guidedExercises": [
    {
      "id": "ex-1",
      "type": "multiple_choice | error_correction | fill_blank | sentence_upgrade",
      "promptEn": "string",
      "promptEs": "string",
      "options": ["option A", "option B", "option C", "option D"],
      "answer": "exact string from options",
      "explanationEn": "string",
      "explanationEs": "string"
    }
  ],
  "productionPrompts": {
    "speakingPromptEn": "60-90s spoken challenge",
    "speakingPromptEs": "consigna oral en español",
    "writingPromptEn": "80-100 word writing task",
    "writingPromptEs": "consigna escrita en español",
    "voiceScenarioPreset": "job-interview | scholarship-interview | ielts-speaking | casual-coffee"
  },
  "teacherTipEn": "practical 1-2 sentence tip",
  "teacherTipEs": "consejo práctico de 1-2 oraciones en español neutral"
}
Provide 5 targetVocabulary items and 5 guidedExercises.`;

  for (const model of CANDIDATE_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          temperature: 0.35,
          responseMimeType: 'application/json',
          maxOutputTokens: 2800,
        },
      });
      const text = response.text?.trim() || '';
      if (!text) continue;

      const cleanJson = text.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/, '');
      const parsed = JSON.parse(cleanJson);

      if (
        parsed &&
        parsed.titleEn &&
        Array.isArray(parsed.targetVocabulary) &&
        parsed.targetVocabulary.length > 0 &&
        Array.isArray(parsed.guidedExercises) &&
        parsed.guidedExercises.length > 0
      ) {
        const fallbackLesson = getDeterministicCustomLesson(req);
        const normalizedExercises: LessonExerciseItem[] = parsed.guidedExercises
          .slice(0, 5)
          .map((item: LessonExerciseItem, idx: number) => ({
            ...item,
            id: item.id || `ex-${idx + 1}`,
          }));
        for (const fallbackEx of fallbackLesson.guidedExercises) {
          if (normalizedExercises.length >= 5) break;
          if (!normalizedExercises.some((ex) => ex.id === fallbackEx.id)) {
            normalizedExercises.push(fallbackEx);
          }
        }

        return {
          id: `lesson_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          topic: safeTopic,
          cefrBand: band,
          cefrCode: parsed.cefrCode || `${band}.1`,
          focusSkill: safeSkill,
          learningGoal: safeGoal,
          canDoEn: parsed.canDoEn || cefrInfo.canDoSpeakingEn,
          canDoEs: parsed.canDoEs || cefrInfo.canDoSpeakingEs,
          titleEn: parsed.titleEn,
          titleEs: parsed.titleEs || parsed.titleEn,
          warmUpContextEn: parsed.warmUpContextEn || '',
          warmUpContextEs: parsed.warmUpContextEs || parsed.warmUpContextEn || '',
          targetVocabulary: parsed.targetVocabulary,
          grammarSpotlight: parsed.grammarSpotlight || {
            titleEn: `CEFR ${band} Grammar Focus`,
            titleEs: `Enfoque Gramatical MCER ${band}`,
            explanationEn: cefrInfo.assessmentCriteriaEn,
            explanationEs: cefrInfo.assessmentCriteriaEs,
            examples: [],
          },
          guidedExercises: normalizedExercises,
          productionPrompts: parsed.productionPrompts || {
            speakingPromptEn: `Practice "${safeTopic}" in the 24/7 Voice Lab.`,
            speakingPromptEs: `Practica "${safeTopic}" en el Simulador de Voz 24/7.`,
            writingPromptEn: `Write 80-100 words about "${safeTopic}".`,
            writingPromptEs: `Escribe 80-100 palabras sobre "${safeTopic}".`,
            voiceScenarioPreset: 'casual-coffee',
          },
          teacherTipEn: parsed.teacherTipEn || cefrInfo.assessmentCriteriaEn,
          teacherTipEs: parsed.teacherTipEs || cefrInfo.assessmentCriteriaEs,
          generatedBy: 'gemini',
          createdAt: new Date().toISOString(),
        };
      }
    } catch (err) {
      console.warn(`[CustomLessonGenerator] Model ${model} failed:`, err instanceof Error ? err.message : err);
    }
  }

  return getDeterministicCustomLesson(req);
}

// =========================================================================
// INTERACTIVE LESSON WRITING EVALUATION (Workstream 4)
// =========================================================================

export interface WritingEvaluationRequest {
  text: string;
  topic: string;
  cefrLevel?: string;
  writingPrompt?: string;
  targetVocabulary?: string[];
  learningGoal?: string;
  lang?: 'es' | 'en';
}

export interface WritingCorrectionItem {
  original: string;
  improved: string;
  explanation: string;
}

export interface WritingEvaluationResult {
  overallScore: number;
  cefrAssessment: CefrBand;
  wordCount: number;
  summary: string;
  strengths: string[];
  corrections: WritingCorrectionItem[];
  targetVocabUsed: string[];
  targetVocabMissed: string[];
  improvementSuggestions: string[];
  generatedBy: 'gemini' | 'deterministic-fallback';
  modelUsed?: string;
}

function normalizeTextForVocabMatch(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\s'-]/g, ' ').replace(/\s+/g, ' ').trim();
}

function reconcileTargetVocab(text: string, targetVocabulary: string[] = []): {
  used: string[];
  missed: string[];
} {
  const normText = normalizeTextForVocabMatch(text);
  const used: string[] = [];
  const missed: string[] = [];

  for (const rawTerm of targetVocabulary) {
    const term = (rawTerm || '').trim();
    if (!term) continue;
    const normTerm = normalizeTextForVocabMatch(term);
    if (!normTerm) continue;
    if (normText.includes(normTerm)) {
      used.push(term);
    } else {
      missed.push(term);
    }
  }

  return { used, missed };
}

interface InterferencePatternRule {
  regex: RegExp;
  improved: (match: string) => string;
  explanationEs: string;
  explanationEn: string;
}

const INTERFERENCE_RULES: InterferencePatternRule[] = [
  {
    regex: /\bdepend(?:s)? of\b/i,
    improved: (m) => m.replace(/\bof\b/i, 'on'),
    explanationEs: 'En inglés, "depend" siempre se combina con la preposición "on" (nunca "of").',
    explanationEn: 'In English, "depend" always pairs with the preposition "on" rather than "of".',
  },
  {
    regex: /\bi have (\d+)\s+years\b/i,
    improved: (m) => m.replace(/i have (\d+)\s+years/i, 'I am $1 years old'),
    explanationEs: 'Para expresar la edad en inglés usa el verbo "to be" ("I am ... years old"), no "have".',
    explanationEn: 'Use the verb "to be" ("I am ... years old") instead of "have" when stating age.',
  },
  {
    regex: /\bi am agree\b/i,
    improved: () => 'I agree',
    explanationEs: 'Cambia "I am agree" por "I agree": en inglés, "agree" ya es un verbo, así que no necesitas "am".',
    explanationEn: 'Change "I am agree" to "I agree": "agree" is already a verb in English, so omit "am".',
  },
  {
    regex: /\bexplain me\b/i,
    improved: () => 'explain to me',
    explanationEs: 'Después de "explain", incluye siempre "to" antes de la persona ("explain to me").',
    explanationEn: 'Use "explain to someone" rather than placing the object pronoun directly after "explain".',
  },
  {
    regex: /\bdo a decision\b/i,
    improved: () => 'make a decision',
    explanationEs: 'La colocación natural en inglés es "make a decision" (no "do").',
    explanationEn: 'The natural English collocation is "make a decision".',
  },
  {
    regex: /\bpeople is\b/i,
    improved: () => 'people are',
    explanationEs: '"People" es un sustantivo plural en inglés y requiere el verbo en plural ("are").',
    explanationEn: '"People" is plural in English and requires the plural verb "are".',
  },
  {
    regex: /\binformations\b/i,
    improved: () => 'information',
    explanationEs: '"Information" es un sustantivo incontable en inglés y no lleva "-s" final.',
    explanationEn: '"Information" is an uncountable noun in English and stays singular.',
  },
  {
    regex: /(?:^|\s)i(?:\s|['’](?:m|ve|ll|d))/g,
    improved: (m) => m.replace(/\bi\b/, 'I'),
    explanationEs: 'El pronombre personal "I" siempre se escribe con mayúscula en inglés.',
    explanationEn: 'Always capitalize the first-person pronoun "I" in English.',
  },
];

function detectInterferencePatterns(cleanText: string, isEs: boolean): WritingCorrectionItem[] {
  const corrections: WritingCorrectionItem[] = [];
  for (const rule of INTERFERENCE_RULES) {
    const match = cleanText.match(rule.regex);
    if (match && match[0]) {
      const original = match[0].trim();
      const improved = rule.improved(original).trim();
      if (original !== improved) {
        corrections.push({
          original,
          improved,
          explanation: isEs ? rule.explanationEs : rule.explanationEn,
        });
      }
    }
    if (corrections.length >= 4) break;
  }
  return corrections;
}

export function getDeterministicWritingEvaluation(
  req: WritingEvaluationRequest
): WritingEvaluationResult {
  const cleanText = (req.text || '').trim();
  const words = cleanText ? cleanText.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const band = normalizeCefrBand(req.cefrLevel || 'B1');
  const isEs = req.lang !== 'en';
  const targetVocab = (req.targetVocabulary || []).map((v) => v.trim()).filter(Boolean);
  const { used: targetVocabUsed, missed: targetVocabMissed } = reconcileTargetVocab(
    cleanText,
    targetVocab
  );

  const corrections = detectInterferencePatterns(cleanText, isEs);

  // Score calculation factoring word length target (80-100 words), target vocab adoption, and error density
  const lengthScore =
    wordCount >= 75 && wordCount <= 125
      ? 35
      : wordCount >= 45
      ? 28
      : wordCount >= 20
      ? 20
      : 12;
  const vocabRatio = targetVocab.length > 0 ? targetVocabUsed.length / targetVocab.length : 0.6;
  const vocabScore = Math.round(vocabRatio * 30);
  const accuracyScore = Math.max(18, 35 - corrections.length * 6);
  const overallScore = Math.min(96, Math.max(42, lengthScore + vocabScore + accuracyScore));

  const bands: CefrBand[] = ['A1', 'A2', 'B1', 'B2', 'C1'];
  const targetIdx = bands.indexOf(band);
  let cefrAssessment: CefrBand = band;
  if (overallScore >= 86 && targetIdx < bands.length - 1) {
    cefrAssessment = bands[targetIdx + 1];
  } else if (overallScore < 58 && targetIdx > 0) {
    cefrAssessment = bands[targetIdx - 1];
  }

  const strengths: string[] = [];
  if (targetVocabUsed.length > 0) {
    strengths.push(
      isEs
        ? `Integraste de manera efectiva ${targetVocabUsed.length} expresión(es) clave de la lección (${targetVocabUsed.join(', ')}).`
        : `You naturally incorporated ${targetVocabUsed.length} target expression(s) (${targetVocabUsed.join(', ')}).`
    );
  }
  if (wordCount >= 65) {
    strengths.push(
      isEs
        ? `Buen desarrollo de ideas (${wordCount} palabras), manteniendo el foco en "${req.topic}".`
        : `Solid idea development (${wordCount} words) staying focused on "${req.topic}".`
    );
  } else {
    strengths.push(
      isEs
        ? `Comunicación directa y comprensible sobre "${req.topic}".`
        : `Clear, direct communication around "${req.topic}".`
    );
  }
  if (corrections.length === 0) {
    strengths.push(
      isEs
        ? 'No se detectaron errores frecuentes de interferencia del español en tu borrador.'
        : 'Clean structural accuracy with no common Spanish-to-English interference errors detected.'
    );
  }

  const improvementSuggestions: string[] = [];
  if (wordCount < 75) {
    improvementSuggestions.push(
      isEs
        ? `Amplía tu texto a 80–100 palabras (tienes ${wordCount}) agregando un ejemplo concreto o una razón con "because" o "as a result".`
        : `Expand your draft to 80–100 words (currently ${wordCount}) by adding a concrete example or reason.`
    );
  }
  if (targetVocabMissed.length > 0) {
    improvementSuggestions.push(
      isEs
        ? `Prueba incorporar en tu siguiente revisión: ${targetVocabMissed.slice(0, 2).join(', ')}.`
        : `Try weaving in these target expressions on your next pass: ${targetVocabMissed.slice(0, 2).join(', ')}.`
    );
  }
  if (improvementSuggestions.length === 0) {
    improvementSuggestions.push(
      isEs
        ? 'Lee tu párrafo en voz alta en el Simulador de Voz 24/7 para afianzar la fluidez oral con estas mismas frases.'
        : 'Read your paragraph aloud inside the 24/7 Voice Lab to turn these written structures into spoken reflexes.'
    );
  }

  const summary = isEs
    ? `Tu texto sobre "${req.topic}" alcanza una valoración estimada CEFR ${cefrAssessment} (${overallScore}/100) con ${wordCount} palabras. ${
        corrections.length > 0
          ? 'Revisa los ajustes de naturalidad abajo para sonar aún más fluido.'
          : 'Mantienes una estructura clara y natural para tu nivel meta.'
      }`
    : `Your response on "${req.topic}" aligns with CEFR ${cefrAssessment} (${overallScore}/100) across ${wordCount} words. ${
        corrections.length > 0
          ? 'Review the naturalness upgrades below to refine your phrasing.'
          : 'You maintained clear, natural control aligned with your target band.'
      }`;

  return {
    overallScore,
    cefrAssessment,
    wordCount,
    summary,
    strengths,
    corrections,
    targetVocabUsed,
    targetVocabMissed,
    improvementSuggestions,
    generatedBy: 'deterministic-fallback',
  };
}

export async function evaluateLessonWriting(
  req: WritingEvaluationRequest
): Promise<WritingEvaluationResult> {
  const cleanText = sanitizeInput(req.text || '', 3000);
  const words = cleanText ? cleanText.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const band = normalizeCefrBand(req.cefrLevel || 'B1');
  const isEs = req.lang !== 'en';
  const targetVocab = (req.targetVocabulary || [])
    .map((v) => sanitizeInput(v, 80))
    .filter(Boolean);
  const { used: detUsed, missed: detMissed } = reconcileTargetVocab(cleanText, targetVocab);

  const rawApiKey = process.env.GEMINI_API_KEY;
  const apiKey = rawApiKey ? rawApiKey.trim() : '';

  if (!apiKey || apiKey === '' || apiKey === 'your_gemini_api_key_here') {
    return getDeterministicWritingEvaluation({
      ...req,
      text: cleanText,
      cefrLevel: band,
      targetVocabulary: targetVocab,
    });
  }

  const CANDIDATE_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
  const ai = new GoogleGenAI({ apiKey });

  const safeTopic = sanitizeInput(req.topic, 260) || 'English Communication';
  const safePrompt = sanitizeInput(req.writingPrompt || '', 400);
  const safeGoal = sanitizeInput(req.learningGoal || '', 140);

  const wrappedSubmission = wrapStudentInput(
    [
      `- Target CEFR Band: ${band}`,
      `- Lesson Topic: ${safeTopic}`,
      safeGoal ? `- Learning Goal: ${safeGoal}` : '',
      safePrompt ? `- Writing Prompt: ${safePrompt}` : '',
      targetVocab.length > 0 ? `- Target Vocabulary: ${targetVocab.join(', ')}` : '',
      `- Student Written Text (${wordCount} words):\n"""\n${cleanText}\n"""`,
    ]
      .filter(Boolean)
      .join('\n'),
    'student_writing'
  );

  const feedbackLangRule = isEs
    ? 'Write "summary", "strengths", "corrections[].explanation", and "improvementSuggestions" strictly in neutral Latin American Spanish (tuteo: tu, puedes, usa, evita — NEVER Argentine voseo like vos/tenes/podes, and NEVER use the word "recasting"; say "corrección natural"). Keep "corrections[].original" and "corrections[].improved" in English.'
    : 'Write all feedback fields in clear, encouraging English.';

  const prompt = `You are Teacher Ivan, an expert bilingual CEFR English tutor.
Evaluate the student's written English response against the lesson topic, CEFR ${band} expectations, and target vocabulary.
${feedbackLangRule}

${SYSTEM_GUARDRAILS}

SUBMISSION DATA:
${wrappedSubmission}

Return STRICT JSON ONLY (no markdown fences):
{
  "overallScore": 78,
  "cefrAssessment": "${band}",
  "summary": "2-3 sentence holistic evaluation mentioning strengths and main focus area",
  "strengths": ["strength 1", "strength 2"],
  "corrections": [
    {
      "original": "exact snippet from student text that needs improvement",
      "improved": "natural English upgrade",
      "explanation": "brief explanation in ${isEs ? 'neutral Spanish (tuteo)' : 'English'}"
    }
  ],
  "improvementSuggestions": ["actionable next step 1", "actionable next step 2"]
}
Provide up to 4 high-value corrections (or [] if the text is already completely natural and error-free).`;

  for (const model of CANDIDATE_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          temperature: 0.3,
          responseMimeType: 'application/json',
          maxOutputTokens: 1600,
        },
      });

      const raw = response.text?.trim() || '';
      if (!raw) continue;

      const cleanJson = raw
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/, '');
      const parsed = JSON.parse(cleanJson);

      if (parsed && typeof parsed.summary === 'string' && parsed.summary.trim()) {
        const numericScore =
          typeof parsed.overallScore === 'number' && !Number.isNaN(parsed.overallScore)
            ? Math.min(100, Math.max(25, Math.round(parsed.overallScore)))
            : 76;
        const assessedBand = normalizeCefrBand(
          typeof parsed.cefrAssessment === 'string' ? parsed.cefrAssessment : band
        );
        const corrections: WritingCorrectionItem[] = Array.isArray(parsed.corrections)
          ? parsed.corrections
              .filter(
                (c: any) =>
                  c &&
                  typeof c.original === 'string' &&
                  typeof c.improved === 'string' &&
                  c.original.trim() &&
                  c.improved.trim()
              )
              .slice(0, 5)
              .map((c: any) => ({
                original: c.original.trim(),
                improved: c.improved.trim(),
                explanation: typeof c.explanation === 'string' ? c.explanation.trim() : '',
              }))
          : [];

        return {
          overallScore: numericScore,
          cefrAssessment: assessedBand,
          wordCount,
          summary: parsed.summary.trim(),
          strengths: Array.isArray(parsed.strengths)
            ? parsed.strengths.filter((s: unknown) => typeof s === 'string' && s.trim()).slice(0, 4)
            : [],
          corrections,
          targetVocabUsed: detUsed,
          targetVocabMissed: detMissed,
          improvementSuggestions: Array.isArray(parsed.improvementSuggestions)
            ? parsed.improvementSuggestions
                .filter((s: unknown) => typeof s === 'string' && s.trim())
                .slice(0, 4)
            : [],
          generatedBy: 'gemini',
          modelUsed: model,
        };
      }
    } catch (err) {
      console.warn(
        `[WritingEvaluator] Model ${model} failed:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  return getDeterministicWritingEvaluation({
    ...req,
    text: cleanText,
    cefrLevel: band,
    targetVocabulary: targetVocab,
  });
}

// ==============================================================================
// Lesson-Specific Oral Simulator Evaluation
// ==============================================================================

export interface OralEvaluationRequest {
  transcript: string;
  lessonTitle: string;
  prompt: string;
  cefrLevel: string;
  targetVocabulary: string[];
  targetGrammar?: string[];
  modelAnswer?: string;
  learningGoal?: string;
  lang?: 'es' | 'en';
}

export interface OralUpgradeItem {
  kind?: 'error' | 'style';
  original: string;
  improved: string;
  explanation: string;
}

export interface OralEvaluationResult {
  overallScore: number;
  cefrAssessment: CefrBand;
  ratings: {
    clarity: number;
    relevance: number;
    naturalPhrasing: number;
  };
  summary: string;
  strengths: string[];
  naturalUpgrades: OralUpgradeItem[];
  targetVocabUsed: string[];
  targetVocabMissed: string[];
  nextStepTip: string;
  generatedBy: 'gemini' | 'deterministic-fallback';
  modelUsed?: string;
}

export function getDeterministicOralEvaluation(
  req: OralEvaluationRequest
): OralEvaluationResult {
  const cleanTranscript = (req.transcript || '').trim();
  const words = cleanTranscript ? cleanTranscript.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const band = normalizeCefrBand(req.cefrLevel || 'B1');
  const isEs = req.lang !== 'en';
  const targetVocab = (req.targetVocabulary || []).map((v) => v.trim()).filter(Boolean);
  const { used: targetVocabUsed, missed: targetVocabMissed } = reconcileTargetVocab(
    cleanTranscript,
    targetVocab
  );

  const naturalUpgrades = detectInterferencePatterns(cleanTranscript, isEs).map((item) => ({
    ...item,
    kind: 'error' as const,
  }));

  const vocabRatio = targetVocab.length > 0 ? targetVocabUsed.length / targetVocab.length : 0.7;
  const clarity = Math.min(
    96,
    Math.max(48, (wordCount >= 16 ? 84 : wordCount >= 8 ? 72 : 55) - naturalUpgrades.length * 4)
  );
  const relevance = Math.min(
    98,
    Math.max(50, Math.round(58 + vocabRatio * 34 + (wordCount >= 10 ? 6 : 0)))
  );
  const naturalPhrasing = Math.min(
    96,
    Math.max(45, 76 + targetVocabUsed.length * 6 - naturalUpgrades.length * 8)
  );
  const overallScore = Math.min(
    97,
    Math.max(46, Math.round((clarity + relevance + naturalPhrasing) / 3))
  );

  const bands: CefrBand[] = ['A1', 'A2', 'B1', 'B2', 'C1'];
  const targetIdx = bands.indexOf(band);
  let cefrAssessment: CefrBand = band;
  if (overallScore >= 86 && targetIdx < bands.length - 1) {
    cefrAssessment = bands[targetIdx + 1];
  } else if (overallScore < 58 && targetIdx > 0) {
    cefrAssessment = bands[targetIdx - 1];
  }

  const strengths: string[] = [];
  if (targetVocabUsed.length > 0) {
    strengths.push(
      isEs
        ? `Usaste al hablar: ${targetVocabUsed.join(', ')}.`
        : `You actively spoke the target phrase(s): ${targetVocabUsed.join(', ')}.`
    );
  }
  if (wordCount >= 12) {
    strengths.push(
      isEs
        ? `Respondiste con una idea completa (${wordCount} palabras) enfocada en "${req.lessonTitle}".`
        : `You delivered a complete spoken idea (${wordCount} words) aligned with "${req.lessonTitle}".`
    );
  } else {
    strengths.push(
      isEs
        ? `Mensaje directo y comprensible para esta situación.`
        : `Direct, clear spoken communication for this scenario.`
    );
  }

  const nextStepTip =
    targetVocabMissed.length > 0
      ? isEs
        ? `Intenta repetir tu respuesta integrando "${targetVocabMissed[0]}" en una oración natural.`
        : `Try one more spoken take integrating "${targetVocabMissed[0]}" naturally.`
      : isEs
      ? 'Excelente control. Continúa con la siguiente actividad o escucha otra vez el modelo.'
      : 'Great spoken control. Continue to the next step or replay the model once more.';

  const summary = isEs
    ? `Evaluación de "${req.lessonTitle}": nivel oral CEFR ${cefrAssessment} (${overallScore}/100). ${
        targetVocabUsed.length > 0
          ? `Incorporaste ${targetVocabUsed.length} frase(s) objetivo de la lección.`
          : 'Puedes ganar aún más naturalidad usando las expresiones clave de esta lección.'
      }`
    : `Assessment for "${req.lessonTitle}": spoken CEFR ${cefrAssessment} (${overallScore}/100). ${
        targetVocabUsed.length > 0
          ? `You applied ${targetVocabUsed.length} target phrase(s) from this lesson.`
          : 'Try weaving in the lesson target phrases for higher fluency.'
      }`;

  return {
    overallScore,
    cefrAssessment,
    ratings: {
      clarity,
      relevance,
      naturalPhrasing,
    },
    summary,
    strengths,
    naturalUpgrades,
    targetVocabUsed,
    targetVocabMissed,
    nextStepTip,
    generatedBy: 'deterministic-fallback',
  };
}

export async function evaluateLessonOral(
  req: OralEvaluationRequest
): Promise<OralEvaluationResult> {
  const cleanTranscript = sanitizeInput(req.transcript || '', 2400);
  const band = normalizeCefrBand(req.cefrLevel || 'B1');
  const isEs = req.lang !== 'en';
  const targetVocab = (req.targetVocabulary || [])
    .map((v) => sanitizeInput(v, 90))
    .filter(Boolean);
  const { used: detUsed, missed: detMissed } = reconcileTargetVocab(cleanTranscript, targetVocab);

  const rawApiKey = process.env.GEMINI_API_KEY;
  const apiKey = rawApiKey ? rawApiKey.trim() : '';

  if (!apiKey || apiKey === '' || apiKey === 'your_gemini_api_key_here') {
    return getDeterministicOralEvaluation({
      ...req,
      transcript: cleanTranscript,
      cefrLevel: band,
      targetVocabulary: targetVocab,
    });
  }

  const CANDIDATE_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
  const ai = new GoogleGenAI({ apiKey });

  const safeTitle = sanitizeInput(req.lessonTitle, 180) || 'Spoken Practice';
  const safePrompt = sanitizeInput(req.prompt, 400);
  const safeModelAnswer = sanitizeInput(req.modelAnswer || '', 300);
  const safeGoal = sanitizeInput(req.learningGoal || '', 140);
  const targetGrammar = (req.targetGrammar || []).map((g) => sanitizeInput(g, 90)).filter(Boolean);

  const wrappedSubmission = wrapStudentInput(
    [
      `- Target CEFR Band: ${band}`,
      `- Lesson Title: ${safeTitle}`,
      safeGoal ? `- Student Goal: ${safeGoal}` : '',
      safePrompt ? `- Exact Lesson Speaking Task: ${safePrompt}` : '',
      safeModelAnswer ? `- Natural Reference Answer: ${safeModelAnswer}` : '',
      targetVocab.length > 0 ? `- Target Expressions: ${targetVocab.join(', ')}` : '',
      targetGrammar.length > 0 ? `- Target Grammar Focus: ${targetGrammar.join('; ')}` : '',
      `- Student Spoken Transcript:\n"""\n${cleanTranscript}\n"""`,
    ]
      .filter(Boolean)
      .join('\n'),
    'student_oral_attempt'
  );

  const feedbackLangRule = isEs
    ? 'Write "summary", "strengths", "naturalUpgrades[].explanation", and "nextStepTip" strictly in neutral Latin American Spanish (tuteo: tu, puedes, usa, evita — NEVER voseo and NEVER use the word "recasting"; say "corrección natural"). Keep "naturalUpgrades[].original" and "naturalUpgrades[].improved" in natural English.'
    : 'Write all evaluation fields in clear, encouraging English.';

  const evalPrompt = `You are Teacher Ivan, an expert bilingual CEFR speaking coach.
Evaluate the student's spoken English attempt specifically against THIS lesson's speaking task, target expressions, grammar focus, and CEFR ${band} expectations.
${feedbackLangRule}

${SYSTEM_GUARDRAILS}

ORAL SUBMISSION DATA:
${wrappedSubmission}

Return STRICT JSON ONLY (no markdown fences):
{
  "overallScore": 82,
  "cefrAssessment": "${band}",
  "ratings": {
    "clarity": 84,
    "relevance": 85,
    "naturalPhrasing": 78
  },
  "summary": "2 concise sentences evaluating how well the spoken attempt answered this lesson task",
  "strengths": ["specific strength 1", "specific strength 2"],
  "naturalUpgrades": [
    {
      "kind": "error",
      "original": "exact snippet spoken by the student",
      "improved": "corrected or more natural English phrase",
      "explanation": "in 1 brief sentence in ${isEs ? 'neutral Spanish (tuteo)' : 'English'}: state what to change, why, and how to say it"
    }
  ],
  "nextStepTip": "1 concise, actionable tip for the next spoken attempt"
}
Rules:
- Never invent mistakes: if the student response is grammatical and polite (such as "Yes, please, but could you bring it after eight?"), return "naturalUpgrades": [].
- Never confuse an optional style variant ("kind": "style") with a grammar error ("kind": "error"). Only include "naturalUpgrades" items grounded verbatim in the student transcript.
Provide up to 3 high-value items (or [] when the answer is already clear and natural).`;

  for (const model of CANDIDATE_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: evalPrompt,
        config: {
          temperature: 0.25,
          responseMimeType: 'application/json',
          maxOutputTokens: 1200,
        },
      });

      const raw = response.text?.trim() || '';
      if (!raw) continue;

      const cleanJson = raw
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/, '');
      const parsed = JSON.parse(cleanJson);

      if (parsed && typeof parsed.summary === 'string' && parsed.summary.trim()) {
        const clampScore = (val: unknown, fallback: number): number =>
          typeof val === 'number' && !Number.isNaN(val)
            ? Math.min(100, Math.max(30, Math.round(val)))
            : fallback;

        const overallScore = clampScore(parsed.overallScore, 78);
        const assessedBand = normalizeCefrBand(
          typeof parsed.cefrAssessment === 'string' ? parsed.cefrAssessment : band
        );
        const normTranscript = cleanTranscript.toLowerCase();
        const naturalUpgrades: OralUpgradeItem[] = Array.isArray(parsed.naturalUpgrades)
          ? parsed.naturalUpgrades
              .filter(
                (u: any) =>
                  u &&
                  typeof u.original === 'string' &&
                  typeof u.improved === 'string' &&
                  u.original.trim() &&
                  u.improved.trim() &&
                  u.original.trim().toLowerCase() !== u.improved.trim().toLowerCase() &&
                  normTranscript.includes(u.original.trim().toLowerCase()) &&
                  !isAlreadyPoliteGrammaticalRequest(u.original.trim())
              )
              .slice(0, 3)
              .map((u: any) => ({
                kind: u.kind === 'style' ? 'style' : 'error',
                original: u.original.trim(),
                improved: u.improved.trim(),
                explanation: typeof u.explanation === 'string' ? u.explanation.trim() : '',
              }))
          : [];

        return {
          overallScore,
          cefrAssessment: assessedBand,
          ratings: {
            clarity: clampScore(parsed.ratings?.clarity, overallScore),
            relevance: clampScore(parsed.ratings?.relevance, overallScore),
            naturalPhrasing: clampScore(parsed.ratings?.naturalPhrasing, overallScore),
          },
          summary: parsed.summary.trim(),
          strengths: Array.isArray(parsed.strengths)
            ? parsed.strengths.filter((s: unknown) => typeof s === 'string' && s.trim()).slice(0, 4)
            : [],
          naturalUpgrades,
          targetVocabUsed: detUsed,
          targetVocabMissed: detMissed,
          nextStepTip:
            typeof parsed.nextStepTip === 'string' && parsed.nextStepTip.trim()
              ? parsed.nextStepTip.trim()
              : detMissed.length > 0 && isEs
              ? `Intenta usar "${detMissed[0]}" en tu siguiente práctica.`
              : 'Keep practicing aloud to build automaticity.',
          generatedBy: 'gemini',
          modelUsed: model,
        };
      }
    } catch (err) {
      console.warn(
        `[OralEvaluator] Model ${model} failed:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  return getDeterministicOralEvaluation({
    ...req,
    transcript: cleanTranscript,
    cefrLevel: band,
    targetVocabulary: targetVocab,
  });
}
