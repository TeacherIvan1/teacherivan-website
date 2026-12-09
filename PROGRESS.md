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
