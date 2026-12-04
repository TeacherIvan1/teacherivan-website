import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Award,
  BookOpen,
  Printer,
  Download,
  Volume2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  Headphones,
  FileText,
  Layers,
} from 'lucide-react';
import { getApiUrl } from '../config/api';
import { useAuthStore } from '../modules/auth/authStore';
import { useNavigationStore } from '../modules/navigation/navigationStore';
import { useTeachingStore } from '../modules/teaching/teachingStore';
import { useTranslation } from '../modules/i18n/languageStore';
import {
  CEFR_LEVELS,
  PRIMARY_GOALS,
  FOCUS_SKILLS,
  translatePrimaryGoal,
  translateFocusSkill,
} from '../modules/i18n/goalLabels';
import type { CustomCefrLesson } from '../modules/curriculum/cefrTypes';

const LESSON_FOCUS_OPTIONS = [
  ...FOCUS_SKILLS,
  'Reading Comprehension',
  'Job Interview & Exam Prep',
] as const;

function escapeHtml(text: string): string {
  return (text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildPrintableWorksheetHtml(lesson: CustomCefrLesson, studentName: string, isEs: boolean): string {
  const title = isEs ? lesson.titleEs : lesson.titleEn;
  const canDo = isEs ? lesson.canDoEs : lesson.canDoEn;
  const context = isEs ? lesson.warmUpContextEs : lesson.warmUpContextEn;
  const grammarTitle = isEs ? lesson.grammarSpotlight.titleEs : lesson.grammarSpotlight.titleEn;
  const grammarExpl = isEs ? lesson.grammarSpotlight.explanationEs : lesson.grammarSpotlight.explanationEn;

  return `<!DOCTYPE html>
<html lang="${isEs ? 'es' : 'en'}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)} — Teacher Ivan</title>
  <style>
    body { font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #1A3153; max-width: 820px; margin: 0 auto; padding: 32px; line-height: 1.55; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #E09B30; padding-bottom: 14px; margin-bottom: 20px; }
    .brand { font-size: 20px; font-weight: 800; color: #1A3153; }
    .badge { background: #1A3153; color: #FAFAFA; padding: 4px 12px; border-radius: 999px; font-size: 11px; font-weight: 700; }
    h1 { font-size: 22px; margin: 0 0 6px; color: #1A3153; }
    h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.08em; color: #9A6515; border-bottom: 1px solid #CBD5E1; padding-bottom: 4px; margin: 22px 0 10px; }
    .cando { background: #EEF3F8; border-left: 4px solid #E09B30; padding: 10px 14px; border-radius: 6px; font-size: 13px; margin-bottom: 14px; }
    .vocab-card { border: 1px solid #CBD5E1; border-radius: 8px; padding: 10px 12px; margin-bottom: 8px; }
    .exercise { border: 1px solid #CBD5E1; border-radius: 8px; padding: 12px; margin-bottom: 10px; }
    .lines { border-bottom: 1px dashed #94A3B8; height: 22px; margin-top: 8px; }
    .key-box { margin-top: 28px; padding-top: 14px; border-top: 2px dashed #CBD5E1; font-size: 12px; }
    @media print { body { padding: 12px; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">Teacher Ivan English Classes</div>
      <div style="font-size: 12px; color: #4A5568;">${isEs ? 'Estudiante' : 'Student'}: ${escapeHtml(studentName)}</div>
    </div>
    <div class="badge">CEFR ${escapeHtml(lesson.cefrCode)} • ${escapeHtml(lesson.focusSkill)}</div>
  </div>
  <h1>${escapeHtml(title)}</h1>
  <div class="cando"><strong>CEFR Can-Do:</strong> ${escapeHtml(canDo)}</div>

  <h2>${isEs ? '1. Contexto y Activación' : '1. Warm-Up & Context'}</h2>
  <p style="font-size: 13px;">${escapeHtml(context)}</p>

  <h2>${isEs ? '2. Vocabulario Clave y Colocaciones' : '2. Target Vocabulary & Collocations'}</h2>
  ${lesson.targetVocabulary
    .map(
      (v) => `<div class="vocab-card">
        <strong>${escapeHtml(v.term)}</strong> <span style="color:#64748B;font-size:12px;">${escapeHtml(v.phonetic || '')} (${escapeHtml(v.partOfSpeech)})</span><br/>
        <span style="font-size:13px;">${escapeHtml(isEs ? v.definitionEs : v.definitionEn)}</span><br/>
        <em style="font-size:12px;color:#334155;">"${escapeHtml(v.example)}"</em>
      </div>`
    )
    .join('')}

  <h2>${escapeHtml(grammarTitle)}</h2>
  <p style="font-size: 13px;">${escapeHtml(grammarExpl)}</p>
  <ul style="font-size: 13px;">
    ${lesson.grammarSpotlight.examples.map((ex) => `<li>${escapeHtml(ex)}</li>`).join('')}
  </ul>

  <h2>${isEs ? '3. Ficha de Práctica Guiada' : '3. Guided Practice Worksheet'}</h2>
  ${lesson.guidedExercises
    .map(
      (ex, i) => `<div class="exercise">
        <div style="font-size:13px;font-weight:700;">${i + 1}. ${escapeHtml(isEs ? ex.promptEs : ex.promptEn)}</div>
        ${
          ex.options && ex.options.length > 0
            ? `<ul style="margin:6px 0 0;padding-left:18px;font-size:12px;">${ex.options
                .map((opt) => `<li>[ &nbsp; ] ${escapeHtml(opt)}</li>`)
                .join('')}</ul>`
            : `<div class="lines"></div><div class="lines"></div>`
        }
      </div>`
    )
    .join('')}

  <h2>${isEs ? '4. Producción Oral y Escrita' : '4. Speaking & Writing Output'}</h2>
  <p style="font-size:13px;"><strong>Speaking:</strong> ${escapeHtml(isEs ? lesson.productionPrompts.speakingPromptEs : lesson.productionPrompts.speakingPromptEn)}</p>
  <p style="font-size:13px;"><strong>Writing:</strong> ${escapeHtml(isEs ? lesson.productionPrompts.writingPromptEs : lesson.productionPrompts.writingPromptEn)}</p>
  <div class="lines"></div><div class="lines"></div><div class="lines"></div>

  <div class="key-box">
    <strong>${isEs ? 'Clave de Respuestas (Answer Key)' : 'Answer Key'}</strong>
    <ol>
      ${lesson.guidedExercises
        .map(
          (ex) =>
            `<li><strong>${escapeHtml(ex.answer)}</strong> — ${escapeHtml(isEs ? ex.explanationEs : ex.explanationEn)}</li>`
        )
        .join('')}
    </ol>
    <p style="margin-top:10px;color:#9A6515;"><strong>${escapeHtml(isEs ? lesson.teacherTipEs : lesson.teacherTipEn)}</strong></p>
  </div>
</body>
</html>`;
}

function buildMarkdownWorksheet(lesson: CustomCefrLesson, isEs: boolean): string {
  const title = isEs ? lesson.titleEs : lesson.titleEn;
  const canDo = isEs ? lesson.canDoEs : lesson.canDoEn;
  return [
    `# ${title}`,
    `**CEFR:** ${lesson.cefrCode} | **Goal:** ${lesson.learningGoal} | **Skill:** ${lesson.focusSkill}`,
    ``,
    `> **CEFR Can-Do:** ${canDo}`,
    ``,
    `## ${isEs ? 'Contexto' : 'Warm-Up Context'}`,
    isEs ? lesson.warmUpContextEs : lesson.warmUpContextEn,
    ``,
    `## ${isEs ? 'Vocabulario Clave' : 'Target Vocabulary'}`,
    ...lesson.targetVocabulary.map(
      (v) => `- **${v.term}** ${v.phonetic || ''}: ${isEs ? v.definitionEs : v.definitionEn} — *"${v.example}"*`
    ),
    ``,
    `## ${isEs ? lesson.grammarSpotlight.titleEs : lesson.grammarSpotlight.titleEn}`,
    isEs ? lesson.grammarSpotlight.explanationEs : lesson.grammarSpotlight.explanationEn,
    ...lesson.grammarSpotlight.examples.map((ex) => `- ${ex}`),
    ``,
    `## ${isEs ? 'Ejercicios de Ficha' : 'Worksheet Exercises'}`,
    ...lesson.guidedExercises.map(
      (ex, i) =>
        `${i + 1}. ${isEs ? ex.promptEs : ex.promptEn}\n` +
        (ex.options ? ex.options.map((o) => `   - [ ] ${o}`).join('\n') : '')
    ),
    ``,
    `## ${isEs ? 'Producción' : 'Production Prompts'}`,
    `- **Speaking:** ${isEs ? lesson.productionPrompts.speakingPromptEs : lesson.productionPrompts.speakingPromptEn}`,
    `- **Writing:** ${isEs ? lesson.productionPrompts.writingPromptEs : lesson.productionPrompts.writingPromptEn}`,
    ``,
    `## Answer Key`,
    ...lesson.guidedExercises.map(
      (ex, i) => `${i + 1}. **${ex.answer}** — ${isEs ? ex.explanationEs : ex.explanationEn}`
    ),
  ].join('\n');
}

export const CustomLessonGeneratorView: React.FC = () => {
  const { lang, isEs } = useTranslation();
  const { user } = useAuthStore();
  const { lessonGeneratorPrefill, clearLessonGeneratorPrefill, setActiveView } = useNavigationStore();
  const selectScenario = useTeachingStore((s) => s.selectScenario);

  const storageKey = user ? `ti_custom_lessons_${user.id}` : 'ti_custom_lessons_guest';

  const [cefrLevel, setCefrLevel] = useState<string>(user?.learningGoals?.targetLevel || 'B1');
  const [learningGoal, setLearningGoal] = useState<string>(user?.learningGoals?.primaryGoal || PRIMARY_GOALS[0]);
  const [focusSkill, setFocusSkill] = useState<string>(user?.learningGoals?.focusSkill || FOCUS_SKILLS[0]);
  const [topic, setTopic] = useState<string>(user?.learningGoals?.personalObjective || '');
  const [contextNotes, setContextNotes] = useState<string>('');

  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedLessons, setSavedLessons] = useState<CustomCefrLesson[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as CustomCefrLesson[]) : [];
    } catch {
      return [];
    }
  });
  const [activeLesson, setActiveLesson] = useState<CustomCefrLesson | null>(null);
  const [exerciseAnswers, setExerciseAnswers] = useState<Record<string, string>>({});
  const [showAnswerKey, setShowAnswerKey] = useState<boolean>(false);
  const [speakingTerm, setSpeakingTerm] = useState<string | null>(null);
  const [mobilePanel, setMobilePanel] = useState<'form' | 'lesson'>('form');

  useEffect(() => {
    if (lessonGeneratorPrefill) {
      if (lessonGeneratorPrefill.cefrLevel) setCefrLevel(lessonGeneratorPrefill.cefrLevel);
      if (lessonGeneratorPrefill.topic) setTopic(lessonGeneratorPrefill.topic);
      if (lessonGeneratorPrefill.focusSkill) setFocusSkill(lessonGeneratorPrefill.focusSkill);
      if (lessonGeneratorPrefill.learningGoal) setLearningGoal(lessonGeneratorPrefill.learningGoal);
      clearLessonGeneratorPrefill();
    }
  }, [lessonGeneratorPrefill, clearLessonGeneratorPrefill]);

  const quickPresets = isEs
    ? [
        'Negociación de salario en entrevista técnica',
        'Defensa de tesis o beca internacional',
        'Presentación de resultados trimestrales',
        'Conversación natural al viajar o hacer networking',
      ]
    : [
        'Salary & System Trade-Offs Tech Interview',
        'International Scholarship Committee Q&A',
        'Quarterly Executive Results Briefing',
        'Natural Travel & Networking Small Talk',
      ];

  const handlePronounce = (phrase: string) => {
    setSpeakingTerm(phrase);
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(phrase);
        u.lang = 'en-US';
        u.rate = 0.92;
        u.onend = () => setSpeakingTerm(null);
        u.onerror = () => setSpeakingTerm(null);
        window.speechSynthesis.speak(u);
      } else {
        setTimeout(() => setSpeakingTerm(null), 900);
      }
    } catch {
      setTimeout(() => setSpeakingTerm(null), 900);
    }
  };

  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    const cleanTopic = topic.trim() || translatePrimaryGoal(learningGoal, 'en');

    setIsGenerating(true);
    try {
      const res = await fetch(getApiUrl('/api/curriculum/generate-lesson'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: cleanTopic,
          cefrLevel,
          learningGoal,
          focusSkill,
          contextNotes: contextNotes.trim(),
          studentObjective: user?.learningGoals?.personalObjective || cleanTopic,
        }),
      });
      const json = await res.json();
      if (!res.ok || json.error || !json.lesson) {
        throw new Error(json.errorEs || json.error || 'Failed to generate lesson.');
      }

      const generated: CustomCefrLesson = json.lesson;
      const updated = [generated, ...savedLessons.filter((l) => l.id !== generated.id)].slice(0, 15);
      setSavedLessons(updated);
      try {
        localStorage.setItem(storageKey, JSON.stringify(updated));
      } catch {}

      setActiveLesson(generated);
      setExerciseAnswers({});
      setShowAnswerKey(false);
      setMobilePanel('lesson');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePrintWorksheet = () => {
    if (!activeLesson) return;
    const html = buildPrintableWorksheetHtml(activeLesson, user?.fullName || 'Student', isEs);
    const w = window.open('', '_blank');
    if (!w) {
      window.print();
      return;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 350);
  };

  const handleDownloadWorksheet = (format: 'html' | 'md') => {
    if (!activeLesson) return;
    const safeSlug = (activeLesson.topic || 'lesson')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 40);
    const content =
      format === 'html'
        ? buildPrintableWorksheetHtml(activeLesson, user?.fullName || 'Student', isEs)
        : buildMarkdownWorksheet(activeLesson, isEs);
    const blob = new Blob([content], {
      type: format === 'html' ? 'text/html;charset=utf-8' : 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `teacherivan-${activeLesson.cefrBand.toLowerCase()}-${safeSlug}.${format}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const currentLesson = activeLesson || savedLessons[0] || null;

  return (
    <section
      id="custom-lesson-generator-view"
      className="flex-1 min-h-0 flex flex-col md:block max-w-6xl mx-auto w-full px-3.5 sm:px-6 py-3 md:py-8 space-y-4 md:space-y-6 overflow-hidden md:overflow-visible"
    >
      {/* Mobile Sub-Switcher (< 768px) to keep 0-scroll 100dvh frame */}
      <div className="md:hidden shrink-0 flex p-1 rounded-2xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)] gap-1">
        <button
          id="mobile-lesson-tab-builder"
          type="button"
          onClick={() => setMobilePanel('form')}
          className={`flex-1 min-h-[42px] rounded-xl font-montserrat font-bold text-xs uppercase tracking-wider cursor-pointer ${
            mobilePanel === 'form' ? 'bg-[#E09B30] text-[#091326]' : 'text-[var(--text-secondary)]'
          }`}
        >
          {isEs ? 'Crear Lección' : 'Create Lesson'}
        </button>
        <button
          id="mobile-lesson-tab-worksheet"
          type="button"
          onClick={() => setMobilePanel('lesson')}
          className={`flex-1 min-h-[42px] rounded-xl font-montserrat font-bold text-xs uppercase tracking-wider cursor-pointer ${
            mobilePanel === 'lesson' ? 'bg-[#E09B30] text-[#091326]' : 'text-[var(--text-secondary)]'
          }`}
        >
          {isEs ? 'Ficha Imprimible' : 'Worksheet'}
        </button>
      </div>

      {/* Desktop Header */}
      <div className="hidden md:flex items-center justify-between gap-4 print:hidden">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1A3153] text-[#E09B30] text-xs font-montserrat font-bold uppercase tracking-wider">
            <Sparkles size={13} aria-hidden="true" />
            <span>{isEs ? 'Estudio Curricular MCER' : 'CEFR Curriculum Studio'}</span>
          </div>
          <h1 className="font-montserrat font-extrabold text-2xl sm:text-3xl text-[var(--text-primary)] tracking-tight">
            {isEs ? 'Generador de Lecciones y Fichas Imprimibles' : 'Custom Lesson Generator & Printable Worksheets'}
          </h1>
          <p className="font-inter text-sm text-[var(--text-secondary)]">
            {isEs
              ? 'Crea lecciones estructuradas según tu nivel MCER, objetivo personal y habilidad prioritaria para estudiar en pantalla o imprimir.'
              : 'Generate CEFR-aligned lessons tailored to your objective and focus skill—study interactively or export clean printable worksheets.'}
          </p>
        </div>
      </div>

      {/* Builder Form Card */}
      <div
        className={`${
          mobilePanel === 'form' ? 'flex-1 min-h-0 overflow-y-auto md:overflow-visible' : 'hidden md:block'
        } print:hidden`}
      >
        <form
          id="custom-lesson-generator-form"
          onSubmit={handleGenerate}
          className="p-4 sm:p-6 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-lg space-y-4"
        >
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {/* CEFR Level */}
            <div>
              <label className="block text-xs font-montserrat font-bold uppercase tracking-wider text-[var(--text-primary)] mb-1.5">
                {isEs ? 'Nivel MCER' : 'CEFR Level'}
              </label>
              <div className="grid grid-cols-5 gap-1">
                {CEFR_LEVELS.map((lvl) => {
                  const selected = cefrLevel === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setCefrLevel(lvl)}
                      className={`py-2 px-1 rounded-xl border text-[11px] font-montserrat font-bold cursor-pointer transition-all ${
                        selected
                          ? 'bg-[#1A3153] text-[#E09B30] border-[#E09B30]'
                          : 'bg-[var(--bg-sunken)] text-[var(--text-primary)] border-[var(--border-hairline)]'
                      }`}
                    >
                      {lvl.replace(' / IELTS', '')}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Learning Goal */}
            <div>
              <label className="block text-xs font-montserrat font-bold uppercase tracking-wider text-[var(--text-primary)] mb-1.5">
                {isEs ? 'Objetivo Principal' : 'Learning Goal'}
              </label>
              <select
                id="lesson-goal-select"
                value={learningGoal}
                onChange={(e) => setLearningGoal(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs font-inter cursor-pointer"
              >
                {PRIMARY_GOALS.map((g) => (
                  <option key={g} value={g}>
                    {translatePrimaryGoal(g, lang)}
                  </option>
                ))}
              </select>
            </div>

            {/* Focus Skill */}
            <div>
              <label className="block text-xs font-montserrat font-bold uppercase tracking-wider text-[var(--text-primary)] mb-1.5">
                {isEs ? 'Habilidad Prioritaria' : 'Focus Skill'}
              </label>
              <select
                id="lesson-skill-select"
                value={focusSkill}
                onChange={(e) => setFocusSkill(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs font-inter cursor-pointer"
              >
                {LESSON_FOCUS_OPTIONS.map((sk) => (
                  <option key={sk} value={sk}>
                    {sk === 'Reading Comprehension'
                      ? isEs
                        ? 'Comprensión de lectura'
                        : 'Reading Comprehension'
                      : sk === 'Job Interview & Exam Prep'
                      ? isEs
                        ? 'Preparación de entrevista y examen'
                        : 'Job Interview & Exam Prep'
                      : translateFocusSkill(sk, lang)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-montserrat font-bold uppercase tracking-wider text-[var(--text-primary)] mb-1">
                {isEs ? 'Tema o situación específica' : 'Lesson Topic / Situation'} *
              </label>
              <input
                id="lesson-topic-input"
                type="text"
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={
                  isEs
                    ? 'ej., Responder preguntas sobre liderazgo en una entrevista'
                    : 'e.g., Answering leadership behavioral questions'
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs font-inter"
              />
            </div>

            <div>
              <label className="block text-xs font-montserrat font-bold uppercase tracking-wider text-[var(--text-primary)] mb-1">
                {isEs ? 'Notas de contexto o dificultad (opcional)' : 'Difficulty / Context Notes (optional)'}
              </label>
              <input
                id="lesson-notes-input"
                type="text"
                value={contextNotes}
                onChange={(e) => setContextNotes(e.target.value)}
                placeholder={
                  isEs
                    ? 'ej., Incluir conectores formales y errores típicos con preposiciones'
                    : 'e.g., Include formal connectors and common preposition traps'
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs font-inter"
              />
            </div>
          </div>

          {/* Quick Presets + Submit */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap gap-1.5">
              {quickPresets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTopic(preset)}
                  className="px-2.5 py-1 rounded-full bg-[var(--bg-sunken)] hover:border-[#E09B30] border border-[var(--border-hairline)] text-[11px] font-inter text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  + {preset}
                </button>
              ))}
            </div>

            <button
              id="generate-custom-lesson-btn"
              type="submit"
              disabled={isGenerating}
              className="px-6 py-3 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-black text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-md cursor-pointer shrink-0 disabled:opacity-50"
            >
              {isGenerating ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
              <span>{isEs ? 'Generar Lección y Ficha' : 'Generate Lesson & Worksheet'}</span>
            </button>
          </div>
        </form>

        {/* Recent Saved Lessons Selector */}
        {savedLessons.length > 1 && (
          <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1">
            <span className="text-[11px] font-montserrat font-bold uppercase text-[var(--text-secondary)] shrink-0">
              <Layers size={12} className="inline mr-1 text-[#E09B30]" />
              {isEs ? 'Guardadas:' : 'Saved:'}
            </span>
            {savedLessons.slice(0, 6).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveLesson(item);
                  setExerciseAnswers({});
                  setShowAnswerKey(false);
                  setMobilePanel('lesson');
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-inter border shrink-0 cursor-pointer ${
                  currentLesson?.id === item.id
                    ? 'bg-[#1A3153] text-[#E09B30] border-[#E09B30] font-bold'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                }`}
              >
                {item.cefrBand} • {item.topic.slice(0, 28)}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Printable Worksheet & Interactive Lesson Stage */}
      <div
        className={`${
          mobilePanel === 'lesson' ? 'flex-1 min-h-0 overflow-y-auto md:overflow-visible' : 'hidden md:block'
        }`}
      >
        {!currentLesson ? (
          <div className="p-8 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-center space-y-3">
            <FileText size={30} className="mx-auto text-[#9A6515] dark:text-[#E09B30]" />
            <h2 className="font-montserrat font-extrabold text-base text-[var(--text-primary)]">
              {isEs ? 'Tu próxima ficha MCER aparecerá aquí' : 'Your next CEFR worksheet will appear here'}
            </h2>
            <p className="font-inter text-xs text-[var(--text-secondary)] max-w-md mx-auto">
              {isEs
                ? 'Elige un nivel, tema y habilidad arriba para generar vocabulario, gramática, ejercicios con respuestas y hoja imprimible.'
                : 'Choose a CEFR level, topic, and focus skill above to generate vocabulary, grammar notes, interactive drills, and a printable worksheet.'}
            </p>
          </div>
        ) : (
          <article
            id="printable-lesson-worksheet"
            className="printable-worksheet p-5 sm:p-7 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xl space-y-6"
          >
            {/* Header + Export Toolbar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#1A3153] text-[#E09B30] text-[11px] font-montserrat font-black uppercase tracking-wider inline-flex items-center gap-1">
                    <Award size={12} />
                    <span>CEFR {currentLesson.cefrCode}</span>
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg-sunken)] border border-[var(--border-hairline)] text-[11px] font-montserrat font-bold text-[#9A6515] dark:text-[#E09B30]">
                    {translatePrimaryGoal(currentLesson.learningGoal, lang)}
                  </span>
                </div>
                <h2 className="font-montserrat font-extrabold text-xl text-[var(--text-primary)]">
                  {isEs ? currentLesson.titleEs : currentLesson.titleEn}
                </h2>
                <p className="text-xs font-inter text-[var(--text-secondary)]">
                  <strong className="text-[var(--text-primary)]">CEFR Can-Do:</strong>{' '}
                  {isEs ? currentLesson.canDoEs : currentLesson.canDoEn}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 print:hidden shrink-0">
                <button
                  id="print-worksheet-btn"
                  type="button"
                  onClick={handlePrintWorksheet}
                  className="px-4 py-2 rounded-xl bg-[#1A3153] hover:bg-[#091326] text-[#FAFAFA] font-montserrat font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <Printer size={14} className="text-[#E09B30]" />
                  <span>{isEs ? 'Imprimir / Guardar PDF' : 'Print / Save PDF'}</span>
                </button>
                <button
                  id="download-worksheet-html-btn"
                  type="button"
                  onClick={() => handleDownloadWorksheet('html')}
                  className="px-3.5 py-2 rounded-xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)] hover:border-[#E09B30] text-[var(--text-primary)] font-montserrat font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download size={14} className="text-[#9A6515] dark:text-[#E09B30]" />
                  <span>.HTML</span>
                </button>
                <button
                  id="download-worksheet-md-btn"
                  type="button"
                  onClick={() => handleDownloadWorksheet('md')}
                  className="px-3.5 py-2 rounded-xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)] hover:border-[#E09B30] text-[var(--text-primary)] font-montserrat font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download size={14} className="text-[#9A6515] dark:text-[#E09B30]" />
                  <span>.MD</span>
                </button>
              </div>
            </div>

            {/* 1. Warm-up / Context */}
            <div className="p-4 rounded-2xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)] space-y-1.5">
              <h3 className="font-montserrat font-bold text-xs uppercase tracking-wider text-[#9A6515] dark:text-[#E09B30]">
                {isEs ? '1. Contexto y Activación' : '1. Warm-Up & Context'}
              </h3>
              <p className="font-inter text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed">
                {isEs ? currentLesson.warmUpContextEs : currentLesson.warmUpContextEn}
              </p>
            </div>

            {/* 2. Vocabulary & Collocations */}
            <div className="space-y-2.5">
              <h3 className="font-montserrat font-bold text-xs uppercase tracking-wider text-[#9A6515] dark:text-[#E09B30] flex items-center gap-1.5">
                <BookOpen size={14} />
                <span>{isEs ? '2. Vocabulario Clave y Colocaciones' : '2. Target Vocabulary & Collocations'}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {currentLesson.targetVocabulary.map((vocab, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-2xl bg-[var(--bg-sunken)]/60 border border-[var(--border-hairline)] flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-montserrat font-extrabold text-sm text-[var(--text-primary)]">
                          {vocab.term}
                        </span>
                        {vocab.phonetic && (
                          <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                            {vocab.phonetic}
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-inter text-[var(--text-secondary)]">
                        {isEs ? vocab.definitionEs : vocab.definitionEn}
                      </p>
                      <p className="text-xs font-inter italic text-[var(--text-primary)]">
                        &ldquo;{vocab.example}&rdquo;
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handlePronounce(vocab.term)}
                      aria-label={`Pronounce ${vocab.term}`}
                      className="p-2 rounded-xl bg-[#1A3153] text-[#E09B30] hover:bg-[#E09B30] hover:text-[#091326] transition-colors cursor-pointer shrink-0 print:hidden"
                    >
                      <Volume2 size={14} className={speakingTerm === vocab.term ? 'animate-pulse' : ''} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* 3. Grammar Spotlight */}
            <div className="p-4 rounded-2xl bg-[#1A3153] text-[#FAFAFA] border border-[#E09B30]/40 space-y-2">
              <h3 className="font-montserrat font-extrabold text-sm text-[#E09B30]">
                {isEs ? currentLesson.grammarSpotlight.titleEs : currentLesson.grammarSpotlight.titleEn}
              </h3>
              <p className="font-inter text-xs sm:text-sm text-[#A7C7E7] leading-relaxed">
                {isEs ? currentLesson.grammarSpotlight.explanationEs : currentLesson.grammarSpotlight.explanationEn}
              </p>
              <ul className="list-disc pl-5 text-xs space-y-1 text-[#FAFAFA]">
                {currentLesson.grammarSpotlight.examples.map((ex, i) => (
                  <li key={i}>{ex}</li>
                ))}
              </ul>
            </div>

            {/* 4. Guided Worksheet Exercises */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-montserrat font-bold text-xs uppercase tracking-wider text-[#9A6515] dark:text-[#E09B30]">
                  {isEs ? '3. Ejercicios de Práctica Guiada' : '3. Guided Worksheet Exercises'}
                </h3>
                <button
                  id="toggle-answer-key-btn"
                  type="button"
                  onClick={() => setShowAnswerKey((v) => !v)}
                  className="px-3 py-1 rounded-full bg-[var(--bg-sunken)] border border-[var(--border-hairline)] text-xs font-montserrat font-bold text-[#9A6515] dark:text-[#E09B30] inline-flex items-center gap-1.5 cursor-pointer print:hidden"
                >
                  {showAnswerKey ? <EyeOff size={13} /> : <Eye size={13} />}
                  <span>
                    {showAnswerKey
                      ? isEs
                        ? 'Ocultar Respuestas'
                        : 'Hide Answer Key'
                      : isEs
                      ? 'Ver Respuestas'
                      : 'Show Answer Key'}
                  </span>
                </button>
              </div>

              <div className="space-y-3">
                {currentLesson.guidedExercises.map((ex, idx) => {
                  const chosen = exerciseAnswers[ex.id];
                  const isCorrect = chosen === ex.answer;
                  return (
                    <div
                      key={ex.id}
                      className="p-4 rounded-2xl bg-[var(--bg-sunken)]/70 border border-[var(--border-hairline)] space-y-2.5"
                    >
                      <p className="font-montserrat font-bold text-xs sm:text-sm text-[var(--text-primary)]">
                        {idx + 1}. {isEs ? ex.promptEs : ex.promptEn}
                      </p>

                      {ex.options && ex.options.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {ex.options.map((opt) => {
                            const selected = chosen === opt;
                            const showCorrectHighlight = (selected || showAnswerKey) && opt === ex.answer;
                            const showWrongHighlight = selected && opt !== ex.answer;
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => setExerciseAnswers((prev) => ({ ...prev, [ex.id]: opt }))}
                                className={`p-2.5 rounded-xl border text-left text-xs font-inter transition-all cursor-pointer ${
                                  showCorrectHighlight
                                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-800 dark:text-emerald-200 font-bold'
                                    : showWrongHighlight
                                    ? 'bg-red-500/15 border-red-500 text-red-700 dark:text-red-300'
                                    : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[#E09B30]'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {(chosen || showAnswerKey) && (
                        <div
                          className={`text-xs font-inter pt-1 flex items-center gap-1.5 ${
                            isCorrect || showAnswerKey
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-[#9A6515] dark:text-[#E09B30]'
                          }`}
                        >
                          <CheckCircle2 size={13} className="shrink-0" />
                          <span>
                            <strong>{ex.answer}:</strong> {isEs ? ex.explanationEs : ex.explanationEn}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 5. Speaking & Writing Output + Teacher Tip */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)] space-y-2">
                <h4 className="font-montserrat font-bold text-xs uppercase tracking-wider text-[#9A6515] dark:text-[#E09B30]">
                  {isEs ? 'Reto Oral (Simulador 24/7)' : 'Speaking Challenge (24/7 Voice Lab)'}
                </h4>
                <p className="text-xs font-inter text-[var(--text-primary)] leading-relaxed">
                  {isEs ? currentLesson.productionPrompts.speakingPromptEs : currentLesson.productionPrompts.speakingPromptEn}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    selectScenario(currentLesson.productionPrompts.voiceScenarioPreset || 'casual-coffee');
                    setActiveView('simulator');
                  }}
                  className="mt-1 px-4 py-2 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer print:hidden"
                >
                  <Headphones size={13} />
                  <span>{isEs ? 'Practicar en Simulador →' : 'Practice in Voice Lab →'}</span>
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)] space-y-2">
                <h4 className="font-montserrat font-bold text-xs uppercase tracking-wider text-[#9A6515] dark:text-[#E09B30]">
                  {isEs ? 'Producción Escrita y Consejo' : 'Writing Prompt & Teacher Tip'}
                </h4>
                <p className="text-xs font-inter text-[var(--text-primary)] leading-relaxed">
                  {isEs ? currentLesson.productionPrompts.writingPromptEs : currentLesson.productionPrompts.writingPromptEn}
                </p>
                <p className="text-xs font-inter font-semibold text-[#9A6515] dark:text-[#E09B30] pt-1">
                  {isEs ? currentLesson.teacherTipEs : currentLesson.teacherTipEn}
                </p>
              </div>
            </div>
          </article>
        )}
      </div>
    </section>
  );
};

export default CustomLessonGeneratorView;
