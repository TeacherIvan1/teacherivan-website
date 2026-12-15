# PROGRESS.md — Shared Agent Progress Log

Shared handoff log for **Antigravity** and **OpenAI Codex**.
**Rule**: Read `AGENTS.md` and this file before starting work, and append a timestamped entry below upon completing any task.

---

## Current Repository Snapshot
- **Branch / Latest Commit**: `main` at `5391041` (`2026-12-07` — *"feat: auto-provision Google Meet on class bookings and enforce tombstone-safe reschedule/cancel sync"*).
- **Active Workspaces**: `client/` (React 19 + Vite 6 + Zustand + Astryx/Tailwind), `server/` (Express + TypeScript + `@google/genai` + Google Sheets/Calendar/Meet/Nodemailer).
- **Deployment Targets**:
  - Frontend: GitHub Pages (`https://teacherivan.com`) via `.github/workflows/deploy.yml`
  - Backend: Render (`https://teacherivan-website.onrender.com`) via `render.yaml`
- **Local Workspace Notes**:
  - `.env` files are intentionally gitignored and must never be committed.
  - Several untracked local directories exist in the repository root (`Maxwell-project/`, `bolivar-reel/`, `comercial-piscina-op3/`, `fielding-website/`, `lalitas-portfolio/`, `lalitas-portfolio-web/`, `mirador-de-la-plata-3d/`, `mirador-de-la-plata-immersive/`, `paleo-htr/`, `parador-santa-maria/`, `residence-3d-webgl-prototype/`, `solaris-3d-prototype/`, `sucre-inmobiliaria-3d-alpha/`, `sucre-real-estate-prototype/`, `witt-platform/`, `witt-project/`)—leave untouched unless explicitly requested.

---

## Progress Log

### 2026-12-08 15:02 (-04:00) — Antigravity
- **Task**: Initialized shared multi-agent memory and coordination files (`AGENTS.md`, `PROGRESS.md`) after integrating OpenAI Codex CLI (`codex-cli 0.174.0`) and IDE extension (`openai.chatgpt@26.1201.41126`).
- **Files Created**:
  - `AGENTS.md` — Documented actual workspace architecture (`client/`, `server/`, `scripts/`, `media-pipeline/`), exact stack/dependencies, `NodeNext` `.js` ESM import convention, `client` explicit test list vs `server` auto-discovery, `DESIGN.md`/Astryx UI rules, Gemini Live native audio & ephemeral token rules, build/test/security commands, and multi-agent handoff rules.
  - `PROGRESS.md` — Established shared handoff log with current `main` baseline (`5391041`).
- **Architectural / Alignment Decisions**:
  - Reconciled `AGENTS.md` against the actual codebase (`client/package.json`, `server/package.json`, `server/src/`, `client/src/`, `DESIGN.md`, `rules.md`, `guidelines.md`, `.github/workflows/deploy.yml`) rather than the older prototype summary in `README.md`.
  - Standardized on appending timestamped entries to `PROGRESS.md` and checking `git status` / `git diff` prior to edits so Antigravity and Codex never clobber each other's work.
- **Verification**: Workspace inspection only (no application code modified).
- **Next Steps**:
  - Sign in to OpenAI Codex with ChatGPT Plus (`codex login` or the Codex sidebar) if not yet authenticated.
  - Run `npm test`, `npm test -w server`, and `npm run security:scan` before the next feature/fix PR to confirm a green baseline.

### 2026-12-08 16:29 (-04:00) — Codex

- Integrated the pinned app-store-compliance guard and added Capacitor Android/iOS projects, separate bundled mobile build, signing and artifact verification, brand launcher assets, localized permissions, and deploy-time app-link association generation. Added bilingual AI consent/reporting, authenticated privacy requests, a public deletion route, and signed-session enforcement. Desktop/web Google login and pricing remain available. The installed app uses email/username sign-in, operator-fulfilled deletion, and an adult-only AI gate disabled by default pending production terms review.
- Passed `npm exec -- tsc --noEmit -p client/tsconfig.json`, `npm exec -- tsc --noEmit -p server/tsconfig.json`, `npm test` (115), `npm test -w server` (30), `npm run build`, `npm run mobile:prepare`, final mobile build/sync, `npm run security:scan`, and `npm audit --omit=dev` (0 known runtime advisories). Draft metadata audits passed for both stores in ES/EN. The targeted Playwright gate passed on the production mobile preview at 360/375/390 px. `node client/verify-design-system.mjs` failed on the guest navbar, hero and Corner Coach selectors, with zero horizontal overflow at 390 px.
- `npm run mobile:compliance` exited 0 with 0 critical, 7 high, and 3 medium findings. The strict `npm run mobile:compliance -- --release` exited 2 on seven pending manual attestations. `android/gradlew.bat -p android :app:bundleRelease --offline --console=plain --max-workers=4 --no-daemon` succeeded. The artifact verifier confirmed an unsigned API 36 AAB with no native libraries. The signed release gate rejected the unsigned AAB as expected.
- See [mobile release execution report](docs/mobile-release-report.md) for the checksum and complete file list and [runbook](docs/mobile-release.md) for exact upload commands. Open items include macOS/Xcode and Apple credentials, Android upload signing and Console access, deploying the web/API routes and association files, production AI terms, reviewer accounts, device tests, privacy forms, and verification of deletion fulfilment. Neither store received an upload.

### 2026-12-08 18:45 (-04:00) — Antigravity
- **Task**: Separated unrelated standalone project directories out of `O:\Escritorio\Converstion Project` into `O:\Projects\` without disturbing Teacher Ivan files or running processes (`media-pipeline\mcp-server.mjs`, `GradleDaemon`, `esbuild.exe`).
- **Moved to `O:\Projects\` (11 folders)**:
  - `O:\Projects\Maxwell-project`
  - `O:\Projects\bolivar-reel`
  - `O:\Projects\comercial-piscina-op3`
  - `O:\Projects\lalitas-portfolio\lalitas-portfolio`
  - `O:\Projects\llajta-crossfit-reel\{remotion-reel,temp_audio}`
  - `O:\Projects\mirador-de-la-plata\{mirador-de-la-plata-3d,mirador-de-la-plata-immersive}`
  - `O:\Projects\residence-3d-webgl-prototype`
  - `O:\Projects\solaris-3d-prototype`
  - `O:\Projects\sucre\sucre-real-estate-prototype`
- **Remaining in Root (7 folders blocked by live OS directory/Git-watcher handles)**:
  - `fielding-website/`, `lalitas-portfolio-web/`, `paleo-htr/`, `parador-santa-maria/`, `sucre-inmobiliaria-3d-alpha/`, `witt-platform/`, `witt-project/` (`Access is denied` on rename while watched by `Antigravity IDE` / `GoogleDriveFS` / Explorer).
- **Verification**: Verified `O:\Projects\` structure, restored and verified `witt-platform` git status (`0` dirty files), and confirmed `git status --short` in `Converstion Project`.
- **Next Steps**: Move the remaining 7 folders into their pre-created `O:\Projects\` directories from a standalone PowerShell terminal after closing `Antigravity IDE` / Explorer windows on `Converstion Project`.

### 2026-12-08 20:04 (-04:00) — Codex

- Added the signed-in Deepgram Voice Lab bridge, Gemini text coaching, streamed Aura audio, localized consent and provider disclosures, and Admin Dev Mode usage. The existing 16 kHz worklet and 24 kHz player are shared with the Gemini fallback for guests and lesson pronunciation.
- The USD 10 default cap reserves costs before vendor requests. Development writes `server/data/voice-usage.json`, and Render uses the existing private Google Sheet for durable reservations. Counts are conservative reservations. Live Deepgram audio, vendor billing, and deployment still need verification after setting `DEEPGRAM_API_KEY` in Render.
- Both `npm.cmd exec -- tsc --noEmit -p {server,client}/tsconfig.json` runs passed. `npm.cmd test` passed 115 client tests and `npm.cmd test -w server` passed 33 server tests including WebSocket ticket and spend-cap regressions. `npm.cmd run build` and `npm.cmd run security:scan` passed, and `client/dist/version.json` was generated.
- The user approved including the previous mobile-release work with this GitHub change. Store signing, uploads, and signed-device compliance remain pending. See [Deepgram Voice Lab](docs/deepgram-voice-lab.md) and the [mobile release runbook](docs/mobile-release.md).

### 2026-12-09 12:25 — Antigravity: Pre-Play-Store Voice Latency, Admin Auth, Security & Encrypted Backup
- **Voice Conversation Latency**:
  - Updated `server/src/services/deepgramVoiceService.ts` to pre-warm the Deepgram STT WebSocket (`openUpstream()`) immediately on `setup`, pipeline Deepgram `/v1/speak` TTS HTTP fetches concurrently with `generateContentStream` while emitting 24 kHz PCM frames in strict FIFO order, and emit per-turn `metrics` (`llmFirstTokenMs`, `ttsFirstByteMs`, `firstAudioSendMs`).
  - Updated `client/src/modules/live/voiceSessionClient.ts`, `client/src/modules/audio/audioManager.ts` (removed duplicate `notifyStats()` per 20 ms frame), and `client/src/modules/conversation/conversationStore.ts` (wired `latencyTracker.markEndOfSpeech()`, `markFirstChunkReceived()`, `onStageMetrics`, and skipped redundant 1.2s client turn-end watchdog auto-finalize on the Deepgram bridge).
- **Admin Login Fix**:
  - Added `server/src/config/env.ts` as the first import in `server/src/index.ts` so `dotenv.config()` runs before `userStore` evaluates `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_PASSWORD_HASH`.
  - Updated `server/src/services/userStore.ts` to resolve admin env vars dynamically with quote/whitespace normalization, sync configured admin credentials on startup, prevent `syncClientUser` / `rehydrateRoster` from escalating non-admin roles or downgrading admin, and surfaced reset guidance cleanly in `server/src/routes/auth.ts`.
  - Added `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, and `BACKUP_ENCRYPTION_KEY` declarations to `render.yaml` and added regression tests in `server/src/services/userStore.test.ts`.
- **Play Store Audit, Git Cleanup & Encrypted Off-Host Backup**:
  - Untracked `server/data/users.json` and `server/data/bookings.json` (`git rm --cached`) and ignored `server/data/*.json` in `.gitignore`.
  - Added `client/public/.well-known/assetlinks.json` for Android App Links (`com.teacherivan.app` `/account-deletion` & `/reset-password`).
  - Upgraded `server/src/services/remoteBackup.ts` with AES-256-GCM encryption (`BACKUP_ENCRYPTION_KEY`), SHA-256 payload verification, `cancelledBookingIds` persistence, production refusal of plaintext uploads, `verifyBackupRestoreRoundTrip()`, and wired `onSaveHook` from `UserStore` and atomic `BookingStore` (`saveCancelledToDisk` + `saveToDisk`). Added unit tests in `server/src/services/remoteBackup.test.ts`.
- **Verification**: `npx tsc -p client/tsconfig.json --noEmit`, `npx tsc -p server/tsconfig.json --noEmit`, `npm test`, `npm test -w server` (36/36 passed), `npm run build`, and `npm run security:scan` all exited `0`.
- **Remaining manual steps**: Configure `ADMIN_PASSWORD_HASH` and `BACKUP_GIST_ID`/`BACKUP_GITHUB_TOKEN` (or `PERSISTENT_KV_URL`) + `BACKUP_ENCRYPTION_KEY` in Render; replace placeholder SHA-256 fingerprint in `client/public/.well-known/assetlinks.json`; complete Play Console Data Safety, signing keystore, and `.app-review-readiness.json` manual attestations.

### 2026-12-09 13:43 — Antigravity: Voice Turn Hang (`PROCESANDO`), `0 turns measured` Fix & First-Clause Streaming
- **Root Causes**:
  - Live deployment (`8236986`) bypassed `geminiLiveClient.ts` for signed-in Voice Lab (`DEEPGRAM_API_KEY` active on Render), so `latencyTracker.markEndOfSpeech()` and `markFirstChunkReceived()` never fired, and `LatencyTracker` only committed `this.records` inside `markFirstChunkPlayed()`/`cancelCurrentTurn()`, leaving `Real-Time Turn Latency` at `0 turns measured`.
  - In `server/src/services/deepgramVoiceService.ts`, `playing` was never reset to `false` when a turn completed, and `SpeechStarted` aborted an in-flight `generation` even when `playing === false`, silently killing Turn 2 without emitting `turn-complete`/`turn-error`.
  - In `server/src/services/voiceBudget.ts`, production `reserveVoiceUsage` performed 3 sequential Google Sheets calls without timeouts on every TTS sentence and every 10s audio bucket.
  - In `client/src/modules/conversation/conversationStore.ts`, `isThinking` (`PROCESANDO`) had no response timeout and wasn't cleared on `onTurnComplete`, `onError`, `onClose`, `handleInterruption`, `stopSession`, or `resetSession`.
- **Changes**:
  - Cached the production monthly budget ledger (`PROD_CACHE_TTL_MS = 60s`) with 8s Sheets timeouts and debounced background flushes (`5s`) in `server/src/services/voiceBudget.ts`.
  - Fixed `playing` lifecycle, guarded `SpeechStarted` barge-in (`if (playing)`), added first-clause flushing (`splitVoiceSentences(pending, true)`), tuned Nova-3 endpointing (`endpointing: '300'`, `utterance_end_ms: '1000'`), added 18s turn timeout / 8s TTS fetch timeout, safe TTS error handling, Gemini model fallback chain, clean `history` rollback, and `turn-error` events in `server/src/services/deepgramVoiceService.ts`.
  - Committed turn records immediately in `LatencyTracker.markFirstChunkReceived()`, updated playback times in-place in `markFirstChunkPlayed()`, added `markTurnFailed()` and `StageLatencyMetrics` in `client/src/modules/latency/latencyTracker.ts`, `client/src/modules/conversation/types.ts`, and `client/src/components/LatencyMetricsPanel.tsx`.
  - Shared `createTurnEventCallbacks` across initial connect and reconnect, added 20s processing watchdog + `onTurnError` clearing, returned `boolean` from `sendTextMessage`, and cleared `isThinking` across all terminal/interruption states in `client/src/modules/conversation/conversationStore.ts`, `client/src/modules/live/voiceSessionClient.ts`, and `client/src/modules/live/geminiLiveClient.ts`.
  - Added unit tests in `client/src/modules/latency/latency.test.ts` and `server/src/services/voiceBudget.test.ts`.
- **Verification**: `npx tsc -p client/tsconfig.json --noEmit`, `npx tsc -p server/tsconfig.json --noEmit`, `npm test`, `npm test -w server` (36/36 passed), `npm run build`, and `npm run security:scan` all exited `0`.

### 2026-12-09 14:21 — Antigravity: Switch Tutor LLM to `gemini-3.5-flash-lite` & Per-Model Timeout Fallback
- **Root Causes (from Render logs)**:
  - `gemini-3.1-flash-lite` returned `503 UNAVAILABLE` and later timed out at `18002ms` (`TURN_TIMEOUT`), while retired fallback models `gemini-2.5-flash-lite` and `gemini-2.5-flash` returned `404 NOT_FOUND` ("no longer available to new users. Please update your code to use `models/gemini-3.5-flash-lite`").
- **Changes**:
  - Updated `server/src/services/deepgramVoiceService.ts` to default to `gemini-3.5-flash-lite` (with `GEMINI_TUTOR_MODEL` / `VOICE_COACH_MODEL` / `GEMINI_MODEL` overrides and fallback chain `['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash']`), added `buildValidContents()` turn normalization, replaced `AbortSignal.timeout` with explicit `AbortController` timers cleaned up in `finally` (`TURN_TIMEOUT_MS = 22_000`, `MODEL_FIRST_TOKEN_TIMEOUT_MS = 7_500`, `TTS_FETCH_TIMEOUT_MS = 8_000`), and added stage/model diagnostics on errors and fallbacks.
  - Updated active Gemini fallback chains in `server/src/services/curriculumGenerator.ts` and `server/src/services/reportService.ts` to `['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash']`.
  - Added `buildValidContents` unit test in `server/src/services/voiceBudget.test.ts`.
- **Verification**: `npx tsc -p server/tsconfig.json --noEmit`, `npx tsc -p client/tsconfig.json --noEmit`, `npm test -w server` (37/37 passed), `npm test` (116/116 passed), `npm run build`, and `npm run security:scan` all exited `0`.

### 2026-12-09 10:27 (-04:00) — Codex

- Implementé Traza Estudio en `studio-prototype/`, con propuesta para estudios, simulación de costos y créditos, tres proyectos de ejemplo, cinco etapas de trabajo y captación local con resumen descargable. Documenté el flujo comercial y operativo, la estructura de archivos y los cuatro wireframes en `studio-prototype/docs/`.
- La geometría esquemática, la planta y los metrados derivan del mismo diseño por revisión. El PDF sirvió como referencia para el futuro flujo IFC y CADCraft. El prototipo usa datos y fuentes locales, reglas de ajuste y tarifas ilustrativas. Los próximos pasos de producto son validar horas y formatos con una muestra de cada estudio e integrar los motores de autoría cuando corresponda.
- En `studio-prototype/`, `npm.cmd install --no-audit --no-fund --fetch-retries=0 --fetch-timeout=15000` y `npm.cmd install @fontsource-variable/inter @fontsource-variable/montserrat --save-exact --no-audit --no-fund --fetch-retries=0 --fetch-timeout=15000` instalaron las dependencias. `npx.cmd tsc --noEmit` y `npm.cmd run build` finalizaron con código 0.
- `npm.cmd run dev` sirve `http://localhost:5190/`. Las tres rutas devolvieron HTTP 200. Playwright con Chromium mediante `node --input-type=module -` verificó navegación, calculadora, proyectos, cinco etapas, revisión compartida, entradas de ajuste, restauración, formulario y descarga a 360, 375 y 390 px, sin errores de consola ni solicitudes externas.

### 2026-12-09 16:02 — Antigravity: `craft-anything` Isolation, Hedged LLM Streaming & End-to-End Voice Latency Instrumentation
- **Root Causes (Render logs `15:20–15:23Z` + API benchmark)**:
  - Render logs showed `turnId: 1` (`8312ms` TTFT on `gemini-3.1-flash-lite`) and `turnId: 3` (`8666ms`) waited serially for `MODEL_FIRST_TOKEN_TIMEOUT_MS` (`7501ms`) on `gemini-3.5-flash-lite` before falling back, whereas `gemini-3.1-flash-lite` answered in `811ms` and `1165ms`. Deepgram Aura-2 TTS consistently took `257–425ms`.
  - Live API testing confirmed `thinkingBudget: 0` fails with `400 INVALID_ARGUMENT` on `gemini-3.5-flash-lite`, while default thinking spiked to `8022ms` on turn 2; `thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }` works cleanly across both `3.5` and `3.1` models.
- **Changes**:
  - Cloned `https://github.com/storytold/craft-anything.git` (`--depth 1`) into gitignored `reference-repos/craft-anything` outside `client/` and `server/` (`cargo` not installed locally; inspected `apps/craft-anything-cli` and `crates/ai` patterns for clean cancellation, pacing/budgets, and stage failure reporting).
  - Updated `server/src/services/deepgramVoiceService.ts` with `ThinkingLevel.MINIMAL`, `compactVoiceInstruction()` (`<= 1800` chars), `MAX_VOICE_HISTORY_TURNS = 8`, `maxOutputTokens: 140`, parallel `racePrimaryAndHedge` (`HEDGE_DELAY_MS = 1500ms` racing `gemini-3.5-flash-lite` against `gemini-3.1-flash-lite`, immediately aborting the loser), and `sttFinalMs` tracking.
  - Updated `client/src/modules/latency/latencyTracker.ts`, `client/src/modules/live/voiceSessionClient.ts`, `client/src/modules/conversation/conversationStore.ts`, and `client/src/components/LatencyMetricsPanel.tsx` to record and display `sttFinalMs`, `llmFirstTokenMs`, `ttsFirstByteMs`, `firstAudioSendMs`, `clientFirstPlayMs`, and `hedged`.
  - Added tests in `server/src/services/voiceBudget.test.ts` and `client/src/modules/latency/latency.test.ts`.
- **Verification**: `npx tsc -p server/tsconfig.json --noEmit`, `npx tsc -p client/tsconfig.json --noEmit`, `npm test -w server` (38/38 passed), `npm test` (116/116 passed), `npm run build`, and `npm run security:scan` all exited `0`. Direct 3-turn `gemini-3.5-flash-lite` (`ThinkingLevel.MINIMAL` + `compactVoiceInstruction`) benchmark: Turn 1 `4518ms`, Turn 2 `2848ms`, Turn 3 `1634ms` (showing why the 1500 ms parallel hedge to `gemini-3.1-flash-lite` is needed during `3.5` queue spikes).

### 2026-12-09 18:40 — Antigravity: Real Google Meet Provisioning, Strict URL Validation & Pending-Link UX
- **Root Cause**: `server/src/services/googleMeetService.ts` (`generateDeterministicMeetCode`) and `server/src/services/bookingStore.ts` fabricated deterministic fake `https://meet.google.com/xxx-yyyy-zzz` URLs (`meetStatus: 'auto_generated'`) when Calendar API wasn't configured, leading students to Google Meet's *"Check your meeting code"* error screen.
- **Changes**:
  - Removed `generateDeterministicMeetCode` and all fake Meet link generators across `server/src/services/googleMeetService.ts` and `server/src/services/bookingStore.ts`.
  - Upgraded `server/src/services/googleMeetService.ts` to support real Google Calendar API (`conferenceData.createRequest` with `hangoutsMeet`) via both OAuth2 Refresh Token (`GOOGLE_CALENDAR_REFRESH_TOKEN`) and Google Workspace Service Account (`GOOGLE_CALENDAR_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, optional `GOOGLE_CALENDAR_IMPERSONATE_EMAIL`), falling back cleanly to verified `GOOGLE_MEET_FALLBACK_URL` / `DEFAULT_MEET_LINK` or `meetStatus: 'pending_host_link'` (empty `meetLink`) with `meetEventId` & `meetProvider`.
  - Updated `server/src/services/bookingStore.ts`, `server/src/routes/bookings.ts` (including admin `PATCH /api/bookings/:id/meet-link` and Calendar cancel via `meetEventId || calendarEventId`), and `server/src/services/googleDbService.ts` to validate real Meet URLs and strip legacy `auto_generated` URLs cleanly.
  - Updated `client/src/modules/auth/vaultSync.ts` (`isValidGoogleMeetUrl`, `getVerifiedMeetUrl`, `sanitizeBookingRecord`), `client/src/components/ClassSchedulerView.tsx`, `client/src/components/DuolingoPathView.tsx`, and `client/src/components/AdminBookingsTable.tsx` so clickable Join Meet buttons only render for verified confirmed links, while `pending_host_link` bookings display a clear bilingual pending notice with a WhatsApp confirmation link (`+591 72878330`) and an admin `"Asignar Meet"` / `"Set Meet"` action.
  - Documented new Google Calendar / fallback env vars in `server/.env.example` and `render.yaml`.
  - Added/updated unit tests in `server/src/services/googleMeetService.test.ts`, `server/src/services/bookingStore.test.ts`, `server/src/services/googleDbService.test.ts`, and `client/src/modules/auth/vaultSync.test.ts`.
- **Verification**: `npx tsc -p server/tsconfig.json --noEmit`, `npx tsc -p client/tsconfig.json --noEmit`, `npm test -w server` (40/40 passed), `npm test` (117/117 passed), `npm run build`, `npm run security:scan`, and fake-generator regex check all exited `0`.

### 2026-12-09 19:25 (-04:00) - Antigravity: Google Calendar OAuth2 Refresh Token Provisioning (Option 1)
- **Changes**:
  - Updated `server/src/services/googleMeetService.ts` to export `GOOGLE_CALENDAR_OAUTH_SCOPES`, `setRuntimeCalendarRefreshToken`, `createCalendarOAuthClient`, and `getGoogleMeetProvisionStatus`, and wired `runtimeCalendarRefreshToken` into `getCalendarClient()` alongside `GOOGLE_CALENDAR_REFRESH_TOKEN`.
  - Added admin-only `GET /api/bookings/calendar-status`, `GET /api/bookings/calendar-oauth/start`, and CSRF-protected (`state` JWT + `Cache-Control: no-store`) `GET /api/bookings/calendar-oauth/callback` endpoints in `server/src/routes/bookings.ts`.
  - Created `server/scripts/get-calendar-refresh-token.mjs` and added `"google:calendar-auth"` in `server/package.json` for local OAuth2 consent and `server/.env` persistence.
  - Set `GOOGLE_CALENDAR_ID` `value: primary` in `render.yaml` and expanded `server/src/services/googleMeetService.test.ts` for `getGoogleMeetProvisionStatus()` (`pending`, `fallback_room`, `oauth2`).
- **Verification**:
  - `npx tsc -p server/tsconfig.json --noEmit` (pass)
  - `npx tsc -p client/tsconfig.json --noEmit` (pass)
  - `npm test -w server`: 41/41 passed
  - `npm test` (client): 117/117 passed
  - `npm run build` (server + client): passed
  - `npm run security:scan`: passed
- **Next**: Run `npm run google:calendar-auth -w server` locally (or visit `/api/bookings/calendar-oauth/start` as admin after whitelisting the redirect URI in Google Cloud Console) and save `GOOGLE_CALENDAR_REFRESH_TOKEN` on Render.

### 2026-12-09 19:16 (-04:00) Codex

- Installed REA 7.0.0 with checksum-verified portable Node v24.24.0 in `O:/Projects/rea-snaptrude-audit`. Applied the Codex-only MCP registration and verified the offline launcher and 274 advertised tools. The running chat needs a restart to load the registration.
- Wrote `O:/Projects/rea-snaptrude-audit/SNAPTRUDE_ARCHITECTURE_REPORT.md` and sanitized evidence. The report covers all six requested pillars and a prioritized Blender, Bonsai, IfcOpenShell, CADCraft MCP and Three.js blueprint. Public evidence includes React, Redux Toolkit, Babylon.js, meshoptimizer WASM, and a WebSocket upgrade to the collaboration host. Signed-in behavior remains open pending an authorized project capture.
- Verification passed for `node -v`, `setup --client codex --skill=false --dry-run`, `setup --client codex --skill=false --yes --json`, `codex mcp get rea --json`, stdio `initialize` and `tools/list`, REA `inspect-web-network-capture` (227 HAR entries), and REA `inspect-web-page`. Playwright/CDP startup checks, a five-module AST import inspection, and the report/evidence validator passed. No application build, unit tests, or secrets scan ran for this report-only task.


### 2026-12-09 19:54 (-04:00) Codex

- Reviewed all 227 sanitized HAR records through the active REA 7.0.0 MCP. Wrote `O:/Projects/rea-snaptrude-audit/HAR_PATTERNS_EXTRACTION.md` and linked it from `SNAPTRUDE_ARCHITECTURE_REPORT.md`. The report labels the startup evidence and editor hypotheses and maps them to IFC-first authoring, CADCraft drawings, and Three.js web twins.
- Built Cota Estudio at `O:/Projects/arch-studio-sales-prototype` with React, TypeScript, Vite, Tailwind, Lucide and React Three Fiber. Three local project fixtures share design data across model, plan and metrados. Published client links pin a revision. The calculator uses illustrative plans with credit caps and carries its scenario into the local pilot summary.
- Passed REA `inspect_web_network_capture` and seven `inspect_analysis_view` pages, the report label and cross-link checks, `npm install --no-audit --no-fund --prefer-offline`, `npx tsc --noEmit` and `npm run build`. Vite reported the lazy 3D bundle size warning. Playwright passed the desktop walkthrough, mobile checks at 360/375/390 px, and local-request and browser-error checks. `npm run dev -- --host 127.0.0.1 --port 5173` remains running and `curl.exe http://localhost:5173/` returned HTTP 200.
- Open item for the audit is an authorized signed-in capture of editor and collaboration behavior. The prototype uses simulated models, pricing and requests. Setup, the sales walkthrough and the cover image prompt are in its README.

### 2026-12-09 20:05 (-04:00) - Antigravity: 5 Lessons/Day x 5 Exercises/Lesson & Humanizer Copy Upgrade
- **Changes**:
  - Extended `NodePedagogicalRole` in `client/src/modules/curriculum/pathTypes.ts` with `'applied'` and added backwards-compatible `-n-3-simulation` to `-n-5-simulation` lookup fallback in `client/src/modules/curriculum/pathCurriculum.ts`.
  - Updated `compileEightWeekGoalTrack` in `client/src/modules/curriculum/weekBlueprintCompiler.ts` so every Monday to Friday unit compiles 5 progressive lessons (`foundation`, `collocations`, `applied`, `production`, `simulation`; 200 lessons/goal) and every lesson compiles 5 distinct exercises (1,000 exercises/goal) with Humanizer normalization, chunked speaking flow builder, and bilingual IPA matching.
  - Resolved two weekly collisions (`dailyFluencyPath.ts` Week 2 Monday, `ieltsPrepPath.ts` Week 2 Friday), eliminated em/en dashes, curly quotes, and AI filler tells across all 5 goal path files (`dailyFluencyPath.ts`, `jobInterviewsPath.ts`, `scholarshipPath.ts`, `ieltsPrepPath.ts`, `businessExecutivePath.ts`).
  - Updated 5-node offsets, role badges, daily `0/5` counter badge, and stepper UI in `DuolingoPathView.tsx`, `SectionOverviewModal.tsx`, and `LessonSimulatorModal.tsx`.
  - Scaled backend `getDeterministicCustomLesson` and `generateCustomLesson` (`server/src/services/curriculumGenerator.ts`) and `upgradeFeatures.test.ts` to 5 guided exercises per generated lesson with Humanizer formatting.
  - Updated `client/src/modules/curriculum/pathCurriculum.test.ts` to enforce 5x5 structure, Humanizer rules, zero duplicates, and 200-lesson stage snapshots across all 5 goal tracks.
- **Verification**:
  - `npx tsc -p server/tsconfig.json --noEmit`: passed
  - `npx tsc -p client/tsconfig.json --noEmit`: passed
  - `npm test -w server`: 41/41 passed
  - `npm test` (client): 117/117 passed
  - `npm run build`: passed (`server` + `client`)
  - `npm run security:scan`: passed


### 2026-12-09 20:53 (-04:00) Codex

- Recorded a signed-in Snaptrude Free-plan fixture in one 12:15 session. Saved the redacted 1080p30 MP4 and timestamped MVP and Phase 2 notes at `O:/Projects/rea-snaptrude-audit/artifacts/SNAPTRUDE_UI_WALKTHROUGH_2026-12-09.mp4` and `O:/Projects/rea-snaptrude-audit/SNAPTRUDE_SIGNED_IN_UI_SESSION.md`.
- Confirmed that a 10 m to 9 m width edit updated the model and net area together and that undo and redo restored both. The follow-up added 8 m² of excluded area. The named fictional project remains on the Free workspace. The two prompts used 50 welcome credits, leaving 150.
- Verified the final file with `ffprobe` (1920×1080, 30 fps, 9 chapters and 3 audio tracks), `ffmpeg -v error -xerror -i <recording> -map 0:v -map 0:a -f null NUL` (full decode passed), six timed mask samples, click marker and report checks, and copy SHA-256 comparisons. The system capture was silent and the microphone had signal. Removed transient raw captures and private frames after delivery.
- The plan gates prevented BIM conversion, model export and a second blank project. Multiplayer, version restore and a narrow browser layout were unverified. No prototype build was required for this recording and documentation task.


### 2026-12-10 10:02 (-04:00) Codex

- Built the standalone Cota Studio planning platform at `O:/Projects/cota-studio-platform` using React 19, TypeScript, Vite, Tailwind, Three.js with R3F and Drei, Framer Motion, and Lucide. The README maps the audited workflow to the prototype and documents the studio walkthrough. The project includes its generated courtyard cover.
- A persistent metric project revision drives picking and editing in 3D, dimensioned sheets, live areas and takeoffs, history, and read-only client snapshots. The guided local agent, fixture templates, parcels, file references, welcome-credit ledger, and ROI simulator are interactive. Export downloads include IFC4, DXF, PDF, CSV, and XLSX. Desktop CAD/BIM and cloud-bridge controls represent the proposed integration.
- Passed `npm install --no-audit --no-fund --prefer-offline` and the direct fflate install, `npx tsc --noEmit`, `npm run lint`, and `npm run build`. Vite reports a size warning for the lazy 3D chunk. Playwright passed the 10 m to 9 m edit and toolbar/keyboard undo and redo, the 8 m² excluded terrace, five exports, pinned client links, guided and blank projects, templates, ROI, credit persistence, desktop and 834/375 px layouts, with no external requests or browser errors. A fake microphone test passed the local note workflow. Independent WebIFC, DXF and workbook parsers verified exported data.
- Verified `npm run dev -- --host 127.0.0.1 --port 5173` over HTTP 200. Vite uses polling for this mapped drive. The earlier Cota sales prototype moved to and responds on `http://localhost:5174`.

### 2026-12-10 10:50 (-04:00) - Antigravity: Infrastructure, Voice Latency, Admin Auth, Encrypted Backup & Play Store Preflight
- **Changes**:
  - **Voice Latency & Turn Reliability**:
    - Updated `server/src/services/deepgramVoiceService.ts` to pre-warm `readVoiceBudget()` alongside STT setup, lower `splitVoiceSentences` first-clause flush threshold to 20 chars (>= 4 words), support `thinkingBudget: 0` for `gemini-2.5*` alongside `ThinkingLevel.MINIMAL` for `gemini-3*`, and abort losing hedge-race controllers immediately when a winner opens.
    - Guarded WebSocket JSON parsing in `client/src/modules/live/voiceSessionClient.ts`, and added `QueuedAudioPlayer.markNextTurnReady()` + `AudioManager.markNextTurnReady()` wired in `conversationStore.ts` so multi-turn `onFirstChunkPlayed` latency metrics always fire on consecutive turns.
    - Added tests in `server/src/routes/voice.test.ts` and `client/src/modules/audio/interruption.test.ts`.
  - **Admin Login Hardening**:
    - Updated `server/src/services/userStore.ts` to unescape shell-escaped `\$` inside `ADMIN_PASSWORD_HASH`, use dynamic `getAdminEmail()` / `getAdminPasswordHash()` / `getAdminPassword()` in `loadFromDisk()`, self-heal missing admin records inside `verifyUserCredentials()`, protect configured `ADMIN_PASSWORD_HASH` in `syncClientUser()` and `rehydrateRoster()`, and preserve newer paid plan timestamps.
    - Expanded `server/src/services/userStore.test.ts` for stale sync overwrite protection and escaped hash handling.
  - **Hosting, First-Party API & Encrypted Backup**:
    - Added `'https://api.teacherivan.com'` and `PUBLIC_API_URL` CORS origin support plus `Cache-Control: no-store` and `voiceCoachModel` / `publicApiUrl` / `backupStatus` in `server/src/index.ts`.
    - Upgraded `saveLog()` in `server/src/services/sheetsService.ts` to atomic temp-file + rename writes, and made remote backup configuration dynamic with `getRemoteBackupStatus()` in `server/src/services/remoteBackup.ts`.
    - Updated `render.yaml` and `.github/workflows/deploy.yml` for `PUBLIC_API_URL`, `VITE_API_URL`, `GEMINI_TUTOR_MODEL`, and remote backup env vars.
    - Added `server/scripts/backup-db.mjs` (`db:backup`, `db:verify-backup` scripts in root & `server/package.json`) and updated `.gitignore` for `backups/` and `*.enc.json`.
  - **Play Store Readiness & Audit Fixes**:
    - Replaced `localhost:3001` fallback in `server/src/routes/bookings.ts` (`APPLE-2.1-STAGING-BACKEND`), removed `@example.com` literal in `client/src/modules/auth/vaultSync.ts`, removed placeholder `client/public/.well-known/assetlinks.json`, and created `scripts/play-store-preflight.mjs` (`npm run release:preflight`).
- **Verification**:
  - `npx tsc -p server/tsconfig.json --noEmit`: passed
  - `npx tsc -p client/tsconfig.json --noEmit`: passed
  - `npm test -w server`: 42/42 passed (10 suites)
  - `npm test` (client): 118/118 passed (27 suites)
  - `npm run build`: passed (`server` + `client`)
  - `npm run mobile:build-web`: passed (`client/dist-mobile`)
  - `npm run db:verify-backup`: passed
  - `npm run security:scan`: passed
  - `npm run release:preflight`: passed (0 failures; 2 manual/env warnings: `.app-review-readiness.json` manual device checks & JDK/Android SDK `.aab` toolchain)
  - `npm run mobile:compliance`: passed (`critical=0`, `high=7`, `medium=3`)
- **Manual / Console Steps Remaining for Play Store Release**:
  - Build and upload-sign the Android `.aab` (`./gradlew bundleRelease` with JDK 17+ / Android SDK and `PLAY_UPLOAD_*` signing vars), upload to Play Console (Data Safety + closed/internal testing), set `MOBILE_ANDROID_SIGNING_SHA256` on GitHub Pages vars for App Links, verify `.app-review-readiness.json`, and configure Render `ADMIN_PASSWORD_HASH`, `BACKUP_ENCRYPTION_KEY`, optional off-host backup (`BACKUP_GIST_ID`/`PERSISTENT_KV_URL`), optional Render Starter Always-On, and optional `api.teacherivan.com` DNS CNAME.

### 2026-12-10 11:25 (-04:00) - Antigravity: Render Production Config, Android AAB Workflow & Live Health Verification
- **Changes**:
  - Updated `server/.env.example` (`GEMINI_LIVE_MODEL=gemini-2.5-flash-native-audio-latest`, `GEMINI_TUTOR_MODEL=gemini-3.5-flash-lite`, `PUBLIC_API_URL`, `BACKUP_ENCRYPTION_KEY`, `BACKUP_GIST_ID`, `BACKUP_GITHUB_TOKEN`, `PERSISTENT_KV_URL`).
  - Added `.github/workflows/android-release.yml` (`workflow_dispatch` workflow using JDK 21 + Android SDK + `npx cap sync android` + `./gradlew bundleRelease` + `scripts/verify-mobile-artifact.py` with `bundletool` and optional `PLAY_UPLOAD_*` release signing + automatic keystore cleanup).
  - Configured `GEMINI_TUTOR_MODEL`, `GOOGLE_CALENDAR_ID=primary`, and a 48-char `BACKUP_ENCRYPTION_KEY` on Render service `srv-db993mc9v7es739h6op0` (`teacherivan-website`, deploy `dep-dcdc5s0m7kps73b888u0` -> `live`).
- **Verification**:
  - Baseline suite (10 checks): `tsc --noEmit` (server & client), `npm test -w server` (42/42), `npm test` (118/118), `npm run build`, `npm run mobile:build-web`, `npm run db:verify-backup`, `npm run security:scan`, `npm run release:preflight` (0 failures), and `npm run mobile:compliance` (`critical=0`).
  - Live `GET https://teacherivan-website.onrender.com/api/health`: `200 OK` (`status: ok`, `voiceCoachModel: gemini-3.5-flash-lite`, `googleDbStatus: connected`, `backupStatus.encrypted: true`, `userCount: 7`, `bookingCount: 7`).
- **Remaining External/Console Steps**:
  - Local Windows host lacks JDK 17+ and Android SDK (`ANDROID_HOME`/`ANDROID_SDK_ROOT`); run the new GitHub Actions `Android Release (.aab)` workflow or `./gradlew bundleRelease` on an Android Studio machine with `PLAY_UPLOAD_*` keystore secrets.
  - Set optional off-host external secrets on Render when ready (`BACKUP_GIST_ID` + `BACKUP_GITHUB_TOKEN` or `PERSISTENT_KV_URL`, `GOOGLE_CALENDAR_REFRESH_TOKEN` or `GOOGLE_MEET_FALLBACK_URL`, `RESEND_API_KEY`/SMTP, `PUBLIC_API_URL` + DNS CNAME for `api.teacherivan.com`, and Starter Always-On plan).
  - Complete Play Console Data Safety, account deletion URL (`https://teacherivan.com/#account-deletion`), 12-tester closed test if required, `MOBILE_ANDROID_SIGNING_SHA256` in GitHub vars, and `.app-review-readiness.json` `checked_on` attestations.

### 2026-12-11 11:02 (-04:00) - Antigravity: Render Enhancements, Backup Gist & Android App Links Publishing
- **Changes**:
  - Updated `.github/workflows/deploy.yml` so `MOBILE_ANDROID_SIGNING_SHA256` reads `${{ vars.MOBILE_ANDROID_SIGNING_SHA256 || secrets.MOBILE_ANDROID_SIGNING_SHA256 }}` and generates `client/dist/.well-known/assetlinks.json` during GitHub Pages deploys.
  - Updated `server/src/index.ts` to expose non-secret `googleMeetStatus` (`getGoogleMeetProvisionStatus()`) in `GET /api/health`.
  - Updated `server/src/services/remoteBackup.ts` to treat a freshly initialized `{}` remote Gist cleanly in `restoreFromRemote()` until the first encrypted backup upload runs.
  - Added `RESEND_API_KEY`, `EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM` (`sync: false`) declarations in `render.yaml`.
  - Created private backup GitHub Gist (`c8f3026c60c4bfab9b0f494f6aab7ab9`) and configured `BACKUP_GIST_ID` on Render (`srv-db993mc9v7es739h6op0`).
- **Verification**:
  - `npx tsc -p server/tsconfig.json --noEmit` & `npx tsc -p client/tsconfig.json --noEmit`: passed
  - `npm test -w server` (42/42), `npm test` (client 118/118), `npm run build`, `npm run security:scan`, `npm run release:preflight` (0 failures), `npm run mobile:compliance` (`critical=0`): all passed.
- **Next**: Monitor live GitHub Pages (`assetlinks.json`) and Render deploy (`/api/health`), then collect external secrets (`BACKUP_GITHUB_TOKEN`, `GOOGLE_CALENDAR_REFRESH_TOKEN` or `GOOGLE_MEET_FALLBACK_URL`, email provider credentials, and optional Starter plan / `api.teacherivan.com` CNAME).

### 2026-12-11 11:57 (-04:00) - Antigravity: Voice Simulator Scalability (30 Concurrent Testers, P0-P3)
- **Changes**:
  - **Config & Render**: Set `MOBILE_AI_ENABLED=true`, `VOICE_MONTHLY_BUDGET_USD=25`, `MAX_CONCURRENT_VOICE_SESSIONS=35` on Render (`srv-db993mc9v7es739h6op0`) and declared them in `render.yaml` and `server/.env.example` (plus `MAX_CONCURRENT_TTS_REQUESTS=12`).
  - **Server Rate Limits, Concurrency & Async I/O**:
    - Keyed `POST /api/voice/session`, `/api/bookings`, `/api/curriculum`, `/api/report`, and `/api/token` rate limiters by `user:${id}` (or IP fallback) and raised `authLimiter` (`60/15m`) and `aiGenLimiter` (`60/10m`) in `server/src/index.ts` and `server/src/routes/voice.ts`.
    - Enforced `MAX_CONCURRENT_VOICE_SESSIONS` (`503 VOICE_SERVER_BUSY`), swept expired sessions/tickets every 60s, and exposed `mobileAiEnabled` + `voiceCapacity` on `/api/health` and `/api/voice/usage`.
    - Removed synchronous `readLocal()`/`writeLocal()` from `reserveVoiceUsage()` in production and moved best-effort mirroring to async `mirrorLocalAsync()` in `server/src/services/voiceBudget.ts`.
    - Upgraded `server/src/services/deepgramVoiceService.ts` with shared `GoogleGenAI` client reuse, synchronous 20ms audio fast-path, `256 KB` WS backpressure, `3 min` idle timeout (`4009 VOICE_IDLE_TIMEOUT`), abort-safe `acquireTtsSlot` semaphore + jittered `429`/`502`/`503` retries, load-aware `computeAdaptiveHedgeDelay()`, and loudspeaker echo-spike barge-in protection.
  - **Client Audio & Mobile Resilience**:
    - Added 1.5s DTX silence suppression to `client/public/worklets/pcm-processor.js`, direct binary `ArrayBuffer` pass-through in `client/src/modules/audio/audioManager.ts` and `client/src/modules/live/voiceSessionClient.ts`, plus jittered exponential reconnect backoff, `VOICE_SERVER_BUSY`/`VOICE_IDLE_TIMEOUT` messages, and 30s backgrounded-tab session cleanup in `client/src/modules/conversation/conversationStore.ts`.
  - **Tests & Load Harness**: Added cap/adaptive-hedge assertions in `server/src/routes/voice.test.ts` and created `server/scripts/load-test-voice.mjs` (`npm run voice:load-test -w server`).
- **Verification**:
  - `npx tsc -p server/tsconfig.json --noEmit` & `npx tsc -p client/tsconfig.json --noEmit`: passed
  - `npm test -w server` (`43/43` passed), `npm test` (`118/118` passed), `npm run voice:load-test -w server` (`30` users, `503` cap on 31st, `1500/1500` PCM frames, `260.9 MB` RSS, `0` residual sessions)
  - `npm run build`, `npm run mobile:build-web`, `npm run security:scan`, `npm run release:preflight` (`0` failures), `npm run mobile:compliance` (`CLEAR: critical=0`): all passed.
- **Next**: Verify live Render deploy `/api/health` and rebuild/verify signed Android `.aab` (`build_number=2`).

### 2026-12-11 12:36 — Humanizer Copy Polish, Natural Spanish/English Refinement, Day/Night UI Audit & 4-Hour Booking Lead-Time Rule (Antigravity)
- **Changes**:
  - **4-Hour Minimum Booking Advance Notice (`server` & `client`)**:
    - Added `MIN_BOOKING_LEAD_TIME_HOURS = 4`, `MIN_BOOKING_LEAD_TIME_MS`, `getSlotStartTimestampMs()`, and `isSlotWithinLeadTime()` in `server/src/services/bookingStore.ts`, rejecting `createBooking()` and `rescheduleBooking()` within 4 hours of start time.
    - Added HTTP `400` (`code: 'BOOKING_LEAD_TIME_REQUIRED'`) checks in `POST /api/bookings` and `PUT / PATCH` reschedule handlers in `server/src/routes/bookings.ts`.
    - Exported `MIN_BOOKING_LEAD_TIME_HOURS`, `getSlotStartTimestampMs`, and `isSlotTooSoon` in `client/src/components/ClassSchedulerView.tsx`, with a 60s clock ticker, disabled `<4h` and past slots (`Cerrado (<4 h)` / `Closed (<4h)`), and upfront guards in `handleBookSlot` / `handleRescheduleToSlot`. Updated `server/src/services/bookingStore.test.ts` (added 4h boundary/reschedule tests) and `server/src/services/upgradeFeatures.test.ts` (pinned future test date `'2099-01-05'`).
  - **Humanizer Copy & Natural Spanish / English Translations**:
    - Refined `client/src/modules/i18n/translations.ts` (`en` and `es` dictionaries) and `client/src/modules/i18n/i18n.test.ts`: neutral LATAM *tuteo*, removed AI hype/academic jargon and stale `Mi Ruta / Recursos & Juegos` references, replaced `maria@example.com` with `maria@correo.com`, fixed grammar slips, and stripped all em/en dashes and curly quotes (verified `0` hits across `translations.ts`, `client/src/components/`, and `client/src/modules/curriculum/`).
    - Cleaned UI copy and dashes across `landing/PortalLanding.tsx`, `landing/ChapterNavPill.tsx`, `landing/MotivationalShowcase.tsx`, `PricingSection.tsx`, `LegalModal.tsx` (documented 4-hour advance booking/reschedule window), `Footer.tsx`, `Header.tsx`, `TrustSection.tsx`, `PlanApprovedModal.tsx`, `InlineLessonOralCoach.tsx`, `AdminBookingsTable.tsx`, `AdminPushNotificationPanel.tsx`, `BrandWordmark.tsx`, `LatencyMetricsPanel.tsx`, `TutorAvatarStage.tsx`, `RiggedCharacter.tsx`, `TutorControls.tsx`, `DuolingoPathView.tsx`, `HeroSection.tsx`, `learningMapBuilder.ts`, and server user-facing messages in `routes/bookings.ts`, `routes/notifications.ts`, `services/emailService.ts`, `services/reminderEvaluator.ts`, and `services/reportService.ts`.
  - **Day & Night Contrast Audit & Fixes**:
    - Added full `dark:` surface, border, text, and alert variants across `client/src/components/StudentReportModal.tsx`, `MandatoryGoalsModal.tsx`, `AiConsentDialog.tsx`, `PrivacyRequests.tsx`, `MobileWelcome.tsx`, and `ClassSchedulerView.tsx`.
- **Verification**:
  - `npx tsc -p server/tsconfig.json --noEmit` & `npx tsc -p client/tsconfig.json --noEmit`: passed
  - `npm test -w server`: `43/43` passed (`10` suites); `npm test` (`client`): `119/119` passed (`27` suites)
  - `npm run build`, `npm run mobile:build-web`, `npm run db:verify-backup`, `npm run security:scan`, `npm run release:preflight` (`0` failures), `npm run mobile:compliance` (`CLEAR`, `0` critical): all passed
  - Playwright check against `vite preview` (`desktop 1280x800` & `mobile 390x844`, Day `ES` & Night `EN`, LegalModal): `0` page errors, `overflowX: false`, `hasEmDash: false`, `hasStaleTabs: false`.
- **Next**: Confirm whether to commit, push to `origin main`, and trigger signed Android `.aab` build (`build_number=3`).

### 2026-12-11 17:25 (-04:00) — Voice Turn Tolerance, Learner-Language Feedback, Single-Use Retry & Guest Quota Accuracy (Antigravity)
- **Changes**:
  - **Pause-Tolerant Turn Detection & Last-Answer Preservation**:
    - Created `server/src/services/voiceTurnEndpoint.ts` (`DEFAULT_STT_ENDPOINTING_MS = 1500`, `DEFAULT_UTTERANCE_END_MS = 1500`, `INCOMPLETE_CLAUSE_GRACE_MS = 650`, `isFillerOrNoiseOnly`, `looksLikeIncompleteClause`, `VoiceTurnAccumulator`) and integrated it into `server/src/services/deepgramVoiceService.ts` while preserving 2+ real-word barge-in interruptions.
    - Updated `client/src/modules/live/geminiLiveClient.ts` (`GEMINI_LIVE_VAD_CONFIG`: `silenceDurationMs: 1500`, `END_SENSITIVITY_LOW`, `prefixPaddingMs: 200`, `START_OF_ACTIVITY_INTERRUPTS`) and `client/public/worklets/pcm-processor.js` (`dtxHoldoverMs = 2600`).
    - Updated `client/src/modules/conversation/types.ts` and `client/src/modules/conversation/conversationStore.ts` (`TURN_END_WATCHDOG_MS = 2600`, `shouldDeferDiagnosticStop`, `finishDiagnosticGracefully`, `StartSessionOptions`, clearer mic-denied/drop guidance without erasing saved reports).
  - **Guest & Free Quota Accuracy (`"Noviembre Gratis"` Removed)**:
    - Created `server/src/services/guestQuotaStore.ts` (`MAX_GUEST_DAILY_ATTEMPTS = 5`, UTC midnight reset) and added `GET /api/token/quota` + guest quota checks on `server/src/routes/token.ts` (exempting `lesson_voice` tokens used by diagnostic retries and lesson audio).
    - Created `client/src/modules/auth/quotaDisplay.ts` (`formatQuotaBadgeLabel`, `formatQuotaResetNote` with safe `loading`/`error`/singular/plural/exhausted states), added `fetchSessionQuota()` in `client/src/modules/auth/tokenService.ts`, removed `"Noviembre Gratis"` from `CompactVoiceSimulator.tsx` and `NovemberPromoBanner.tsx`, and added the 90s diagnostic wrap-up timer to `CompactVoiceSimulator.tsx` and `MobileVoiceCockpit.tsx`.
  - **Learner-Language Feedback & Single-Use Diagnostic Retry**:
    - Updated `server/src/services/reportService.ts` and `server/src/routes/report.ts` (`feedbackLanguage` default `'es'` / explicit `'en'`, `"Nivel MCER estimado"` / `"Estimated CEFR level"` + 90s sample caveat, `assessTranscriptReliability`, `filterGroundedErrors`, `buildPracticeFocus`, `evaluateDiagnosticRetry`, `POST /api/report/retry-feedback`).
    - Updated `client/src/modules/audio/personaVoicePlayer.ts` (bilingual `feedback` read-aloud mode), `client/src/modules/report/types.ts`, `reportService.ts`, `reportStore.ts` (`retryByReportId`, synchronous double-tap lock), `translations.ts`, `StudentReportModal.tsx`, `client/src/utils/analytics.ts` (coarse consent-gated diagnostic events stripping transcript/audio fields), and created `client/src/components/DiagnosticRetryCard.tsx`.
  - **Tests & Pilot Checklist**:
    - Added `server/src/services/voiceTurnEndpoint.test.ts`, `server/src/services/guestQuotaStore.test.ts`, extended `server/src/services/reportService.test.ts`, created `client/src/modules/report/diagnosticRetryAndQuota.test.ts` (registered in `client/package.json`), and added `docs/voice-diagnostic-pilot-checklist.md`.
- **Verification**:
  - `npx tsc -p server/tsconfig.json --noEmit` & `npx tsc -p client/tsconfig.json --noEmit`: passed
  - `npm test -w server`: `54/54` passed (`13` suites); `npm test` (`client`): `123/123` passed (`28` suites)
  - `npm run build`, `npm run mobile:build-web`, and `npm run security:scan`: passed
  - Narrow-viewport Playwright check (`390x844` on `vite preview` with mocked quota/report APIs): verified quota error/plural/singular/exhausted states, `"Nivel MCER estimado: B1"` & `"Estimated CEFR level: B1"`, preserved English examples, error recovery keeping original report visible, single-use retry completion, `0` page errors, `scrollWidth <= innerWidth` (`384/390`).
- **Pending Physical-Device Checks**: Live 5-phone pilot usability test on Android/iOS cellular/room acoustics using `docs/voice-diagnostic-pilot-checklist.md`.

### 2026-12-11 17:40 (-04:00) — Friendly Deepgram Aura-2 Voices & Bilingual Segmented Playback (Antigravity)
- **Changes**:
  - **Centralized Server Voice Configuration (`server/src/config/voiceModels.ts`)**:
    - Mapped `teacher-ivan` (`en`: `aura-2-aries-en`, audition alt: `aura-2-arcas-en`, `es`: `aura-2-sirio-es`) and `emma` (`en`: `aura-2-vesta-en`, audition alt: `aura-2-helena-en`, `es`: `aura-2-estrella-es`), with `normalizeTutorPersona`, `normalizeSpokenLanguage`, and `resolveDeepgramTtsModels` (honoring env overrides without inferring feedback language from transcripts).
    - Updated `server/.env.example` and `docs/deepgram-voice-lab.md`.
  - **Server TTS Synthesis & Transport (`server/src/services/deepgramVoiceService.ts`, `server/src/routes/voice.ts`)**:
    - Extracted `requestDeepgramTtsStream` reusing the existing Deepgram `/v1/speak` (24 kHz linear16) transport, concurrency semaphore, and `voiceBudget` reservation for both live role-play (`startDeepgramVoiceSession`) and discrete feedback segments (`synthesizeDeepgramSegment`). Kept STT `nova-3` and turn-endpointing timings (`1500ms`) unchanged.
    - Added `POST /api/voice/speak` in `createVoiceRouter` (`optionalAuth`, `voiceSessionLimiter`, `X-AI-Consent: teacher-ivan-ai-v2`, `204` when `DEEPGRAM_API_KEY` is unset, ordered multi-segment synthesis, and `429`/`503` handling).
  - **Client Segmented Bilingual Playback & UI (`client/src/modules/report/feedbackSpeech.ts`, `client/src/modules/audio/personaVoicePlayer.ts`, `StudentReportModal.tsx`, `DiagnosticRetryCard.tsx`)**:
    - Built `buildFeedbackSpeechSegments`, `buildRetryFeedbackSpeechSegments`, and `resolveExplicitFeedbackLanguage` so Spanish feedback keeps English examples in English and honors explicit English feedback settings.
    - Added `PersonaVoicePlayer.speakSegments` and Deepgram routing in `speak` with `204` fallback to Gemini Live, abort/interruption handling, and non-blocking text preservation when speech synthesis returns `503`/`429`.
    - Wired segmented audio controls into `StudentReportModal.tsx` (`#listen-report-summary-btn`) and `DiagnosticRetryCard.tsx` (`#hear-retry-feedback-btn`), while keeping separate `{ language: 'en' }` replay controls for target phrases, follow-up questions, and model answers.
  - **Synthetic Audition Script & Tests**:
    - Added `server/scripts/audition-aura2-voices.mjs` (synthetic lines only) and regression suites `server/src/config/voiceModels.test.ts`, `server/src/routes/voiceSpeak.test.ts`, and `client/src/modules/report/feedbackSpeech.test.ts` (registered in `client/package.json`).
- **Verification**:
  - `npx tsc -p server/tsconfig.json --noEmit` & `npx tsc -p client/tsconfig.json --noEmit`: passed
  - `npm test -w server`: `61/61` passed (`13` suites)
  - `npm test` (`client`): `126/126` passed (`28` suites)
  - `npm run build`, `npm run mobile:build-web`, and `npm run security:scan`: passed
  - `node --import tsx server/scripts/audition-aura2-voices.mjs`: exited `0`, printed all 6 synthetic voice targets, and skipped live API synthesis because `DEEPGRAM_API_KEY` is not set locally.
- **Pending Live Checks**: Run live Deepgram audition (`DEEPGRAM_API_KEY=... node --import tsx server/scripts/audition-aura2-voices.mjs --write`) to compare A1-A2 clarity, warmth, and pacing across primary vs. audition alternatives, and verify playback/interruption on physical desktop/mobile browsers.

### 2026-12-11 17:55 (-04:00) | Codex | Fielding y Maxwell, gestión 2027

La raíz corresponde a Teacher Ivan. En `O:\fielding-project`, `git status --short --branch`, `git branch -a`, `git worktree list`, `git diff --stat` y `git log -1 --oneline` (con `-c safe.directory=O:/fielding-project -C O:\fielding-project`) identificaron un único checkout en `04b6ce2`, coincidente con la referencia local de la rama que publica la demo en Pages. Hay recursos locales de marca y un formulario sin seguimiento. El código incluye Next.js, plantillas docentes, reglas SIGED, filiación y estado de demo en localStorage. Las rutas de semilla y currículo usan archivos bajo `public/seed`. Las otras dos copias encontradas son portales web de los colegios.

Se solicitó la ruta del repositorio operativo o confirmación de que la copia anterior cumple esa función. Solo se actualizó esta bitácora. Implementación, arranque, compilación, pruebas de navegador, aislamiento y pruebas de Gemini quedan pendientes de esa identificación. No se ejecutó el importador de datos ni se contactaron servicios externos.

### 2026-12-11 17:58 (-04:00) — Patient Conversation Partner & A2-B1 Hotel Check-In Pilot (Antigravity)
- **Changes**:
  - **Hotel Check-In Pilot Scenario (`client/src/modules/teaching/teachingStore.ts`, `translations.ts`, `TutorControls.tsx`)**:
    - Added `HOTEL_CHECKIN_SCENARIO` (`hotel-checkin`, Travel & Hospitality A2-B1) focused on front-desk check-in and one simple room request (such as asking for an extra towel), with bilingual EN/ES metadata and a scenario selector chip.
  - **Patient Conversation Partner Prompt (`client/src/modules/teaching/instructionBuilder.ts`, `server/src/services/deepgramVoiceService.ts`)**:
    - Instructed the tutor to respond in 1 to 2 short sentences (3 max) at the learner's level, ask only one question per turn, prioritize meaning and acknowledge specific details before grammar, avoid repeating "Great job!", ask one short clarification if needed, offer a brief starter phrase when stuck without finishing sentences for the learner, save Fluency corrections for the end, and keep Active Correction recasts strictly after completed turns.
    - Raised `MAX_VOICE_INSTRUCTION_CHARS` from `1800` to `4800` so Deepgram Voice Lab prompts retain all conversational and acoustic directives intact.
  - **Success-First Feedback & Polite Option vs. Error Separation (`server/src/services/reportService.ts`, `client/src/modules/report/types.ts`, `feedbackSpeech.ts`, `DiagnosticRetryCard.tsx`)**:
    - Extended `PracticeFocus['mode']` with `'polite_upgrade'`, added `politeUpgrade` to `reportResponseSchema` (`maxOutputTokens: 1500`), added `detectPoliteRequestUpgrade` and `separatePoliteUpgradesFromErrors`, and updated `buildPracticeFocus`, `generateLocalFallbackReport`, and `evaluateDiagnosticRetry` so grammatical requests like "Can you give me one more towel?" stay out of `topErrors`, celebrate what was communicated first, present "Could I have an extra towel, please?" in English as a polite option with Spanish-by-default explanations, and avoid inventing errors when transcripts are brief or error-free.
  - **Tests & Live Gemini Text Pilot**:
    - Added assertions in `client/src/modules/teaching/teaching.test.ts`, `i18n.test.ts`, `feedbackSpeech.test.ts`, created `server/src/services/hotelPilot.test.ts` (4 tests covering hesitant beginner pause + polite upgrade, filler buffering + zero invented mistakes, error-free hotel check-in, and error-vs-polite demotion), and created `server/scripts/pilot-hotel-checkin.mjs`.
- **Verification**:
  - `npx tsc -p server/tsconfig.json --noEmit` & `npx tsc -p client/tsconfig.json --noEmit`: passed
  - `npm test -w server`: `65/65` passed (`14` suites); `npm test` (`client`): `127/127` passed (`28` suites)
  - `npm run build`, `npm run mobile:build-web`, `npm run security:scan`: passed
  - `node --import tsx server/scripts/pilot-hotel-checkin.mjs` (live `gemini-3.5-flash-lite` text pilot): passed (`greatJobRepeats=0`, `topErrors: []` across all 3 profiles, Spanish feedback by default; Profile 1 used `local-heuristic-fallback` after truncated Gemini JSON while Profiles 2 and 3 completed via `gemini-3.5-flash-lite`).
- **Pending Spoken Listening Checks**: Live audio test on physical phone/desktop mics for real human pause cadence, barge-in interruption, and listening to Deepgram Aura-2 warmth/pacing once `DEEPGRAM_API_KEY` is configured.

### 2026-12-14 17:45 (-04:00) — End-to-End Android Audit, Safe-Area Fix, Map Gesture Stability & A1-B1 Lesson Quality (Antigravity)
- **Changes**:
  - **Safe-Area Insets & Bottom Navigation Clearance (`client/src/index.css`, `App.tsx`, `MobileWelcome.tsx`, `MobileVoiceCockpit.tsx`, `LessonSimulatorModal.tsx`, `Header.tsx`, `BrandWordmark.tsx`, `ClassSchedulerView.tsx`, `NotificationCenter.tsx`, shared modals)**:
    - Added unified CSS safe-area variables (`--ti-safe-top`, `--ti-safe-bottom`, `--ti-safe-left`, `--ti-safe-right`) using `var(--safe-area-inset-*, env(safe-area-inset-*, 0px))` so Android WebView < 140 (native `DecorView` padding) and WebView >= 140 (edge-to-edge CSS insets + IME resize) never double-pad.
    - Fixed `#mobile-portal-bottom-tabs` (`min-h-[60px] h-auto pt-1.5 ti-bottom-bar-safe` replacing fixed `h-[60px]`), removed `h-[100dvh]` overflow from the authenticated `fixed inset-0` shell, tightened mobile `<BrandWordmark>` + `<Header>` spacing (`scrollWidth <= 360px`), removed inner bottom safe-area duplication in `MobileVoiceCockpit` (scaling halo/avatar for small `360x640` screens and adding `ti-sheet-bottom-safe` to sheets), added safe insets to `LessonSimulatorModal` header/main/footer and mobile drawers/modals, and made form modal cards `max-h-full` inside scrollable safe-padded backdrops for soft-keyboard clearance.
  - **Interactive Map Scroll Stability & Drag-vs-Tap Guard (`client/src/App.tsx`, `DuolingoPathView.tsx`, `NotificationCenter.tsx`)**:
    - Replaced `overflow-x-hidden` on `#duolingo-winding-path-canvas` and `overflow-hidden` on `#duolingo-section-header-bar` with `overflow-x-clip`, keeping `#view-map` (`overflow-y-auto overflow-x-clip overscroll-y-contain`) as the sole vertical scroll container.
    - Converted `#goal-track-picker-drawer` into an anchored overlay dialog (`z-[135]`) with `useScrollLock`, backdrop/Escape close, and zero map layout shift.
    - Added a `10px` pointer-movement threshold (`handleInteractivePointerDown` / `handleInteractivePointerMove` / `consumeDragFlag`) on lesson nodes and week/day tabs so slow, fast, or diagonal scroll drags never trigger accidental node opens, while deliberate taps work on the first tap. Added a click-away + scroll-lock backdrop behind `NotificationCenterHost`.
  - **A1, A2 & B1 Curriculum Quality, Hotel Dialogue & Oral/Report Grounding (`pathTypes.ts`, `weekBlueprintCompiler.ts`, `dailyFluencyPath.ts`, `LessonSimulatorModal.tsx`, `UnitGuidebookModal.tsx`, `InlineLessonOralCoach.tsx`, `instructionBuilder.ts`, `reportService.ts`, `curriculumGenerator.ts`)**:
    - Audited A1/A2/B1 sample units in `dailyFluencyPath.ts`, fixing CEFR mismatches (`have been living... since June`, `on a daily basis`, `wrap up work`/`whip up dinner`/`wind down`, `call it a night` removed from A1 Week 1), removing false grammar flags (`"Usually I drink tea before breakfast."`, `"Can we reschedule the call for next Monday at 3?"`, `never "The AC doesn't work right now"`), switching Week 3 Wednesday to `hotel-checkin`, and adding concrete situations, observable oral objectives, and playable model dialogues across the 8 intervened A1/A2/B1 units (plus `optionsEs`/`correctAnswerEs` bilingual MC support and conversational response matching in Lesson 5).
    - Updated `instructionBuilder.ts`, `reportService.ts` (`isAlreadyPoliteGrammaticalRequest`), and `curriculumGenerator.ts` (`evaluateLessonOral` + `getDeterministicOralEvaluation`) so valid polite turns (`"Yes, please, but could you bring it after eight?"`) are never flagged as errors or misclassified as grammar mistakes, while real errors (`"I am agree"` -> `"I agree"`) explain concisely in Spanish by default what to change, why, and how to say it.
- **Verification**:
  - `npx tsc -p server/tsconfig.json --noEmit` & `npx tsc -p client/tsconfig.json --noEmit`: passed
  - `npm test -w server`: `66/66` passed; `npm test`: `128/128` passed (`28` suites)
  - `npm run build`, `npm run mobile:build-web`, `npm run security:scan`, `npm run release:preflight` (`0` failures), `npm run mobile:compliance` (`CLEAR`, `0` critical): all passed
  - Automated Playwright checks on `client/dist-mobile` (`360x640`, `390x844`, `48px` 3-button / `24px` gesture / `0px` WebView<140 insets, `135%` font scale, `360x360` keyboard viewport, diagonal map drag, goal picker, lesson scroll preservation): all passed (`10/10` + `4/4`).
  - `npx cap sync android` + local Gradle `assembleDebug bundleRelease` + `verify-mobile-artifact.py` (unsigned local verification build, `com.teacherivan.app`, API `36`, `0` native libraries, `version.json: 20261214213418-43bec03`): passed.
- **Next / Blocker**: Confirm highest Play Console `versionCode` used to date and run signed build (`Android Release (.aab)` workflow or local `PLAY_UPLOAD_*` vars); physical Android phone QA pending (`0` devices on `adb devices`).

### 2026-12-15 11:05 (-04:00) - Voice Playback Stability, Bilingual Read-Aloud & Persona Voices (`Achird` / `Sulafat`) (Antigravity)
- **Root Causes Reproduced Locally (`DEEPGRAM_API_KEY` unset, live route via `gemini-2.5-flash-native-audio-latest`)**:
  - `QueuedAudioPlayer` previously used a fixed `0.02s` lead, dropped trailing odd bytes in `base64ToFloat32Array`, scheduled `playFloat32Buffer` unserialized across async `AudioContext.resume()`, lacked de-click ramps (`source.stop(0)`) and headroom limiting (raw PCM hit `0.0 dBFS`, `1-79` clipped samples/turn), forced non-native `24kHz`/`16kHz` `AudioContext` rates, and flipped `isPlaying = false` on brief network jitter gaps (live probe showed up to `202-414ms` inter-burst pauses causing 3-18 underruns on bursty turns).
  - `PersonaVoicePlayer` wrapped feedback scripts in `<speak>...</speak>`, causing Gemini Live to answer prompts as a chatbot in `8/12` live probe turns instead of reading Spanish/English feedback verbatim; it also retried silently from scratch when a socket dropped after partial audio.
  - Legacy Gemini voices (`Puck` and `Aoede`) did not match Teacher Ivan (warm, lively, patient) or Emma (sweet, curious, calm), and `server/src/services/deepgramVoiceService.ts` checked only `message.voice === 'Aoede'` to identify Emma.
- **Changes**:
  - `client/public/worklets/pcm-processor.js`: bounded `consumed = Math.min(Math.floor(this.resampleIndex), this.inputBuffer.length)` in the native-to-16kHz downsampler.
  - `client/src/modules/audio/queuedAudioPlayer.ts` & `client/src/modules/audio/audioManager.ts`: added `decodePcm16Base64` odd-byte carry-over across chunks, native hardware sample-rate `AudioContext`s, fixed `0.88` master headroom + `DynamicsCompressorNode` peak limiter, serialized FIFO chunk scheduling queue, `0.025s` initial lead with adaptive mid-turn recovery (`0.16 -> 0.45s`), `4ms` silence/recovery fade-in, `6ms` de-click fade-out on real hardware `AudioParam`s (preserving sync mock compatibility), `450ms` quiet-tail `isPlaying` debounce with `markTurnComplete()` flush, and non-PII `getDiagnostics()`.
  - `client/src/modules/live/geminiLiveClient.ts`, `voiceSessionClient.ts`, `conversationStore.ts`, `server/src/services/deepgramVoiceService.ts`: serialized WebSocket `onmessage` decoding frames in FIFO order, passed explicit `persona` on setup, and added `resolveBridgePersona` (`Sulafat`/`Vindemiatrix`/`Leda`/`Aoede` + explicit `persona: 'emma'`).
  - `client/src/modules/audio/personaVoicePlayer.ts` & `teaching/instructionBuilder.ts`: switched primary Gemini Live voices to `Achird` (Teacher Ivan, alternatives `Umbriel`, `Puck`) and `Sulafat` (Emma, alternatives `Vindemiatrix`, `Leda`, `Aoede`), replaced `<speak>` tags with a strict verbatim bilingual narrator prompt + `formatSegmentsForBilingualNarrator`, suppressed silent mid-turn replays when partial audio already played, preserved strict single-engine isolation on Deepgram errors, and added steady voice-stability guidance within the 4800-char cap.
  - Regression tests added in `client/src/modules/audio/interruption.test.ts`, `client/src/modules/report/feedbackSpeech.test.ts`, `client/src/modules/curriculum/pathCurriculum.test.ts`, and `server/src/routes/voice.test.ts`.
  - Gitignored synthetic WAV audition and before/after comparison samples saved under `.local/voice-samples/` (`before/`, `candidates/`, `after/`, `metrics.json`).
- **Verification**:
  - `npx tsc -p client/tsconfig.json --noEmit` & `npx tsc -p server/tsconfig.json --noEmit`: passed.
  - `npm test` (`client`: `132/132` passed across `28` suites) and `npm test -w server` (`66/66` passed across `14` suites): passed after final edit.
  - `npm run build`, `npm run mobile:build-web`, and `npm run security:scan`: passed (`0` secrets).
  - Chrome Playwright check on `http://localhost:5173/` (`127.0.0.1:3001` API live): verified `/api/health` (`200`), `/api/token/quota` (`guest`, `5`), `/api/voice/speak` (`204`), `Teacher Ivan` / `Emma` persona switching, AI consent flow, native `48kHz` Web Audio `AudioBuffer(24kHz)` + limiter + fade ramp, `0` horizontal overflow on desktop/390px mobile, and `0` `pageerror`s.
  - `npx cap sync android` synced `client/dist-mobile`; `:app:assembleDebug` blocked locally only because `ANDROID_HOME` / `android/local.properties` Android SDK is not configured on host; `adb devices` reported `0` attached phones.
- **Pending Manual Verification**: Real human microphone session on desktop/mobile (`http://localhost:5173`), listening comparison of WAV samples in `.local/voice-samples/`, physical Android device QA, and Deepgram Aura-2 live test once `DEEPGRAM_API_KEY` is active.
