# Teacher Ivan 90s Voice Diagnostic: 5-Phone Usability Pilot Checklist

Target cohort: **5 consenting adults** testing guest flow on real mobile phones (mix of Android Chrome + iOS Safari / Android `.aab`).
Privacy rule: **Zero raw audio recordings or speech transcripts are sent to analytics.** Consented analytics (`ti_cookie_consent_v1`) records only coarse funnel counters (`voice_tutor_launch`, `diagnostic_completed`, `diagnostic_retry_started`, `diagnostic_retry_completed`, `voice_mic_denied`, `voice_connection_dropped`).

---

## Pre-Flight Per Tester
- Confirm verbal or written consent to observe the 3-minute session and note friction points.
- Open `https://teacherivan.com` (or local/staging URL) in a fresh incognito/guest session (no signup required).
- Verify top badge shows real remaining guest attempts (not `"Comprobando intentos..."` stuck and zero `"Noviembre Gratis"` references).
- Choose **Spanish** (`ES`) for T1–T4 and **English** (`EN`) for T5 (confirm feedback matches chosen UI language).

---

## Live Task Checks (During Test)
1. **Pause tolerance & turn taking (90s diagnostic):**
   - Ask tester to pause ~1 second mid-sentence (e.g., *"Last weekend I... [1s pause] ...went to the market."*)
   - Pass criteria: Tutor does **not** interrupt mid-sentence; replies once after *"market."*
2. **Barge-in / Interruption:**
   - Have tester interrupt Emma/Teacher Ivan mid-reply with a short phrase (*"Wait, let me add one thing."*).
   - Pass criteria: Tutor audio stops immediately and listens to the tester's interruption.
3. **Final answer at 90s:**
   - Observe behavior as timer reaches `01:30`.
   - Pass criteria: Simulator shows *"Guardando tu última respuesta..."* / *"Saving your final answer..."* instead of discarding an in-progress final sentence.
4. **Feedback comprehension (`ES` default / `EN` explicit):**
   - Ask tester in plain words: *"¿Qué nivel estimado te salió y por qué? ¿Qué frase debes cambiar según el reporte?"*
   - Pass criteria: Tester correctly identifies **"Nivel MCER estimado"** (knowing a 90s check is orientative, not a formal placement exam) and can read/explain the English quote + better phrasing.
5. **Optional Single-Use Retry (`Vuelve a intentarlo` / `Try that answer again`):**
   - Ask tester to tap the retry button, read/hear the fresh English question, speak one answer applying the correction, and review the short retry feedback.
   - Confirm retry button is locked/completed afterward (single-use), guest quota did NOT drop for the retry, and original report remains accessible.
6. **Edge recovery check (at least 1 tester):**
   - Simulate mic denial or temporary airplane-mode drop during retry.
   - Pass criteria: Clear actionable error + text fallback appears; completed report stays visible.

---

## Participant Friction Log

| ID | Device / Browser | UI Lang (`ES`/`EN`) | Cut off mid-pause? (`Y/N`) | Explained feedback in own words? (`Y/N`) | Used correction in retry? (`Y/N`) | Stuck Point / Notes |
| --- | --- | --- | --- | --- | --- | --- |
| P1 | | ES | | | | |
| P2 | | ES | | | | |
| P3 | | ES | | | | |
| P4 | | ES | | | | |
| P5 | | EN | | | | |

---

## Pass Bar Before Broad Rollout
- At least 4/5 complete the 90s sample with zero premature mid-sentence cutoffs.
- 5/5 explain what their estimated CEFR level and key correction mean.
- At least 4/5 apply the correction in their optional retry.
- Zero lost reports on mic denial or dropped mobile connections.
