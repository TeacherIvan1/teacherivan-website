# AGENTS.md — Teacher Ivan (`gemini-live-english-tutor`)

Shared engineering guide and coordination rules for all AI coding agents (**Antigravity**, **OpenAI Codex**, etc.) and contributors working in this repository.

---

## 1. Project Overview & Architecture

**Teacher Ivan** (`teacherivan.com`) is a bilingual (`ES` primary / `EN`) Bichronous English Coaching Platform combining a 24/7 real-time Gemini Live voice tutor (**Teacher Ivan** / **Emma**), goal-tailored 8-week Mon–Fri CEFR learning maps, spoken diagnostics, and 1-on-1 live class scheduling with automatic Google Meet provisioning.

### Repository Layout (npm Workspaces)
- `client/` (`gemini-live-tutor-client`): React + Vite + TypeScript SPA deployed to GitHub Pages (`.github/workflows/deploy.yml`). Also configured for Capacitor (`capacitor.config.json`, `com.teacherivan.app`, `webDir: "client/dist"`).
  - `client/src/components/`: UI views, modals, rigged mascot stages (`teacher-ivan-rig.svg`, `emma-rig.svg`), interactive map (`DuolingoPathView.tsx`), booking (`ClassSchedulerView.tsx`), and admin panels.
  - `client/src/design-system/astryx/`: Swizzled Meta Astryx primitives (`Button`, `Badge`, `Card`, `Dialog`, `SegmentedControl`, `Table`, `FormLayout`, etc.) and `client/src/styles/astryx-teacher-ivan-theme.css`.
  - `client/src/modules/`: Domain modules—**keep these boundaries strictly separated**:
    - `conversation/` — Zustand session/transcript state (`conversationStore.ts`, `transcriptCleaner.ts`).
    - `teaching/` — Tutoring objectives, prompts, and persona instructions (`teachingStore.ts`, `instructionBuilder.ts`).
    - `curriculum/` — 8-week Mon–Fri CEFR paths, `learningMapBuilder.ts`, `weekBlueprintCompiler.ts`.
    - `audio/` — Web Audio `AudioWorkletNode` capture (16 kHz PCM mono) and `queuedAudioPlayer.ts` playback (24 kHz PCM mono with barge-in cutoff).
    - `live/` — Direct browser-to-Gemini WebSocket client (`geminiLiveClient.ts`).
    - `auth/`, `report/`, `sprint/`, `notifications/`, `i18n/`, `latency/`, `navigation/`, `dev/`, `debug/`.
- `server/` (`gemini-live-tutor-server`): Node.js + Express + TypeScript backend (port `3001` in dev), deployed on Render (`render.yaml`).
  - `server/src/index.ts` — Express app, Helmet, CORS, rate limiting, and `/api/health`.
  - `server/src/routes/` — `token.ts`, `auth.ts`, `bookings.ts`, `curriculum.ts`, `notifications.ts`, `report.ts`, `sheets.ts`.
  - `server/src/services/` — Ephemeral token minting (`geminiAuth.ts` via `@google/genai` `authTokens.create`), Google Sheets DB sync (`googleDbService.ts`, `sheetsService.ts`), Google Meet (`googleMeetService.ts`), `userStore.ts`, `bookingStore.ts`, `emailService.ts`, `reportService.ts`, `curriculumGenerator.ts`.
- `scripts/`: Root security/secrets scanner (`check-secrets.mjs`).
- `media-pipeline/`: Gitignored Remotion 4 + Three.js video/social pipeline (`media-pipeline/package.json`); keep separate from `client/` and `server/` runtime code.
- **Note on untracked root directories**: Several unrelated local prototype folders in the workspace root (`Maxwell-project/`, `bolivar-reel/`, `fielding-website/`, `witt-platform/`, etc.) are untracked and outside this project's scope. Do not modify or stage them unless explicitly asked.

### Core Voice & Security Rules (Non-Negotiable)
1. **Voice Providers**: Google Gemini Live (`gemini-live-1` via Google AI Studio Gemini Developer API) is the sole conversational and lesson voice provider for Teacher Ivan (`Achird`) and Emma (`Sulafat`). It uses server-minted single-use ephemeral tokens (`uses: 1`) from `POST /api/token`, the 16 kHz microphone worklet, and the 24 kHz audio player with barge-in support. Do not add separate STT/TTS providers or automatic fallback providers.
2. **Official Docs First**: Verify current official Gemini Live API documentation before changing model names, audio formats, or `@google/genai` SDK methods.
3. **Server-Side Key Isolation**: `GEMINI_API_KEY`, `JWT_SECRET`, Google service account credentials, and SMTP secrets live **only** in `.env` / `server/.env` or Render environment variables. Never commit `.env` or expose keys in `client/`. The browser receives short-lived single-use tokens (`uses: 1`) from `POST /api/token`.
4. **Paid Services**: Additional paid services or billing dependencies require separate authorization.

---

## 2. Tech Stack & Dependencies

- **Runtime & Package Manager**: Node.js (v22 in CI; v24 locally) with `npm` workspaces (`client`, `server`) and root `concurrently`.
- **Frontend (`client/package.json`)**:
  - React `^19.0.0`, React DOM `^19.0.0`, Vite `^6.1.0`, TypeScript `^5.7.3`
  - State: Zustand `^5.0.3`
  - Styling & Design System: Tailwind CSS `^3.4.19`, `@astryxdesign/core` `^0.7.16`, `@astryxdesign/theme-neutral` `^0.7.16`, `@stylexjs/stylex` `^0.19.2`, `lucide-react` `^0.475.0`
  - Motion & 3D: `gsap` `^3.15.1`, `lenis` `^1.3.27`, `three` `^0.187.0`
  - Verification: `playwright` `^1.64.1` (design-system/browser audit scripts in `client/scripts/` and `client/verify-design-system.mjs`)
- **Backend (`server/package.json`)**:
  - Express `^4.21.2`, TypeScript `^5.7.3`, `tsx` `^4.19.2`
  - AI & Google APIs: `@google/genai` `^2.29.1`, `googleapis` `^190.0.0`, `google-auth-library` `^10.9.1`
  - Security & Auth: `helmet` `^8.3.0`, `cors` `^2.8.5`, `cookie-parser` `^1.4.7`, `express-rate-limit` `^8.7.5`, `jsonwebtoken` `^9.0.3`
  - Email & Config: `nodemailer` `^10.6.4`, `dotenv` `^16.4.7`
- **Testing**: Node.js built-in test runner (`node --import tsx --test`) across both `client` and `server` (no Jest or Vitest).

---

## 3. Coding Conventions, Naming & UI Standards

### TypeScript & Module Conventions
- Both `client` (`tsconfig.json`) and `server` (`tsconfig.json`) enforce `"strict": true` with ESM (`"type": "module"`).
- **Server (`moduleResolution: "NodeNext"`)**: Relative imports inside `server/src/` **must** use `.js` extensions (e.g., `import tokenRouter from './routes/token.js';`).
- **Client (`moduleResolution: "bundler"`)**: Relative imports omit `.ts`/`.tsx` extensions.
- **Formatting**: There is no ESLint or Prettier config in the repo; match existing style—2-space indentation, single quotes in TypeScript imports/strings, trailing semicolons, and concise JSDoc/file headers for non-obvious behavior.
- **Naming**:
  - React components: `PascalCase` (`TutorControls.tsx`, `ClassSchedulerView.tsx`)
  - Stores, services, utilities, hooks: `camelCase` (`conversationStore.ts`, `geminiAuth.ts`)
  - Unit tests: colocated `*.test.ts` next to the module under test (e.g., `bookingStore.test.ts`, `pathCurriculum.test.ts`). Note: `client/package.json` `"test"` lists client test files explicitly—add new client test files to that script when creating them. `server/scripts/run-tests.mjs` auto-discovers all `server/src/**/*.test.ts` files.

### UI, Design System & Copy Rules (from `DESIGN.md`, `rules.md`, `guidelines.md`)
- **Brand Palette**: Strictly `#1A3153` (Deep Navy), `#091326` (Midnight Navy), `#E09B30` (Warm Amber primary CTA; `#9A6515` for accessible amber text on light), `#A7C7E7` (Soft Denim borders/dark-mode accents), `#4A5568` (Slate body), `#FAFAFA` (Off-White). **Never** use generic purple, magenta, or neon-cyan AI gradients.
- **Typography**: `Montserrat` (`font-heading`/`font-display`) for headings and uppercase CEFR badges (`tracking-[0.15em]`); `Inter` (`font-body`/`font-sans`) for body and controls.
- **Components & Accessibility**: Prefer `client/src/design-system/astryx/` primitives, 4px/8px Tailwind spacing, `1px` crisp borders, `>= 44px` mobile touch targets, WCAG AA/AAA contrast, `:focus-visible` rings, `prefers-reduced-motion` support, and zero horizontal overflow (`scrollWidth <= clientWidth`) at `360px–390px`.
- **Copy Discipline**: Zero system emojis in header/UI chrome; use neutral pan-LATAM Spanish *tuteo* (never *voseo*); never expose engineering jargon (`LLM`, `VAD`, `WebSocket`, `PCM`, `AudioWorklet`) in student-facing copy.
- **Humanizer Writing Standard (Permanent)**: Every UI copy, article, news item, description, heading, or text written or edited in this workspace MUST follow [`.agent/skills/humanizer/SKILL.md`](.agent/skills/humanizer/SKILL.md) and [`.agents/rules/humanizer-writing.md`](.agents/rules/humanizer-writing.md) (no empty not-X-but-Y contrasts, no forced triads, no em/en dashes as universal connectors, no inflated promotional prose, no dramatic one-line closers; natural Spanish with straight quotes and varied sentence length, preserving all real facts verbatim).

---

## 4. Build, Security & Test Commands

Run from the repository root (`o:\Escritorio\Converstion Project`):

- **Start dev (server + client)**: `npm run dev`
  - Backend only (`http://localhost:3001`): `npm run dev:server`
  - Frontend only (`http://localhost:5173`, proxies `/api` to `:3001`): `npm run dev:client`
- **Build**:
  - Both workspaces: `npm run build`
  - Client (`tsc && vite build`): `npm run build:client`
  - Server (`tsc`): `npm run build:server`
- **Tests**:
  - Client unit tests: `npm test` (or `npm test -w client`)
  - Server unit tests (auto-sets `NODE_ENV=test` and `DISABLE_GOOGLE_SHEETS_SYNC=true`): `npm test -w server`
- **Security & Design Checks**:
  - Secrets scan (`client/src`, `server/src`, and `client/dist` if built): `npm run security:scan`
  - Design-system & mobile ergonomics Playwright gate (requires `npm run dev:client` running on `:5173`): `node client/verify-design-system.mjs`
- **No dedicated linter**: Typechecking (`npm run build`) + `npm run security:scan` + unit tests serve as the verification gate (matching `.github/workflows/deploy.yml`).

---

## 5. Multi-Agent Coordination Rules

Both **Antigravity** and **OpenAI Codex** operate in this workspace. Follow these rules on every task:

1. **Read Shared Memory First**: Before making any plan or edits, read `AGENTS.md` and `PROGRESS.md` (plus `.agents/rules/project-rules.md` and relevant sections of `DESIGN.md` for UI/voice work).
2. **Respect Uncommitted Work**: Always check `git status` and `git diff` before editing. **Never** overwrite, revert, or discard uncommitted changes created by the user or another agent unless explicitly instructed.
3. **Avoid Simultaneous File Conflicts**: If another agent has active edits in a file or module, work in an isolated module or wait/coordinate before touching those files.
4. **Update `PROGRESS.md` After Every Task**: Before finishing a task, append a brief timestamped entry (`YYYY-MM-DD HH:MM`) under `## Progress Log` in `PROGRESS.md` noting:
   - Which agent performed the work (`Antigravity` or `Codex`)
   - Concise summary of files changed and behavior implemented
   - Key architectural or design decisions
   - Exact build/test/scan commands run and their results
   - Recommended next steps or open items
