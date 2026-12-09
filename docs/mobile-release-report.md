# Teacher Ivan mobile release execution report

8 December 2026 · `com.teacherivan.app` · initial version `1.0.0` / build `1`

**Android bundle built and validated locally. Store submission remains blocked on signing, deployment, and the review attestations.** The Apple native project is prepared for an archive on macOS.

## Compliance audit and remediation

| Area | Result |
| --- | --- |
| Guard integration | Cloned the upstream v2.5.7 rule pack at `ad37ccff08d6aeb3d0eb7eeb8ab4e8145412eade`. The npm workflow runs the upstream guard, its iOS privacy validator, and the repository secret scanner. Git ignores the clone, media pipeline, and local release tooling. |
| iOS | Added the Capacitor Xcode/SPM project for iOS 15+, localized microphone purpose strings, bundled privacy manifest, Associated Domains entitlement, and branded launcher assets. The app uses no app-level required-reason APIs found in the reviewed source. The actual archive’s framework manifests and signing still require Xcode verification. |
| Android | Added API 36 targeting, Gradle release bundles, version/signing settings, microphone and audio settings permissions, HTTPS-only networking, backup exclusion, verified-link intent filters, and R8/resource shrinking. Reminders are shown in-app and require no notification permission. |
| Shared privacy | Added bilingual Google Gemini disclosure and revocable consent, microphone failure handling, in-app AI reporting, authenticated data/deletion requests, and a public account deletion page. The API confirms receipt after the existing mail transport accepts the request. Account deletion still requires operator fulfilment across the active stores and backup/restore paths. |
| Authentication and commerce | Removed unsigned legacy session-token acceptance, stopped issuing sessions from an unverified profile identifier, limited self-healing data to authenticated users, and removed password hashes from student auth responses. Legacy sessions or fallback credentials may require sign-in or an email reset. Store builds use email/username login and omit external upgrade links. Website Google sign-in and purchase routes remain available on the website. |
| Mobile build decisions | Store bundles load local assets and use the existing Render API. Native AI is off by default and, when enabled, requires a signed-in adult and explicit consent. Native session bearer and generated report history stay in memory. Status bar appearance follows the theme and the mic control provides haptic feedback on devices that support it. |
| Runtime dependencies | Updated the locked transitive versions to body-parser 1.20.9, qs 6.16.2, and ws 8.23.1. npm reported zero known vulnerabilities in the production dependency tree after the update. |

The guard initially flagged an unrelated curriculum word as gambling and the localhost development fallback as a release endpoint. The curriculum distractor was replaced and development now uses the Vite proxy while the production default points to Render. The final strict scan reported **7 critical, 7 high, and 3 medium**. All seven critical items were outstanding manual attestations. The high/medium results include domain association deployment, an undated readiness record, and heuristics for website analytics, session storage, local reports, fixture strings, cancellation comments, and use of third-party AI. Website analytics reads cookie consent before activation, and the native build skips it. Native consent and reporting require device verification even when the browser tests pass. [Upstream scan coverage](https://github.com/mjmirza/app-store-compliance/blob/ad37ccff08d6aeb3d0eb7eeb8ab4e8145412eade/docs/WHAT-THE-SCAN-PROVES.md)

## Verification

| Command or check | Result |
| --- | --- |
| `npm exec -- tsc --noEmit -p client/tsconfig.json` and server equivalent | Passed |
| `npm test` | Passed, 115 tests |
| `npm test -w server` | Passed, 30 tests, including real HTTP requests against a local test app with a mock mail transport |
| `npm run build` | Passed for server and client. Vite emitted a chunk-size warning. |
| `npm run mobile:prepare` | Passed for local preparation. The first pass logged the source findings, then built, rescanned, and synced both Capacitor projects. |
| Final `npm run mobile:build-web` and `node node_modules/@capacitor/cli/bin/capacitor sync` | Passed. The store build excluded the web development environment variables after a local API URL was caught in an earlier candidate. |
| `npm run mobile:compliance` | Source scan completed and exited 0 with 0 critical, 7 high, and 3 medium findings. |
| `android/gradlew.bat -p android :app:bundleRelease --offline --console=plain --max-workers=4 --no-daemon` | Passed, including R8, resource shrinking, and release lint. Gradle reported future deprecation warnings. |
| `npm run mobile:verify-artifact -- android android/app/build/outputs/bundle/release/app-release.aab --bundletool .local/mobile-toolchain/bundletool.jar` | Passed with bundletool 1.18.3. Confirmed API 36, the package ID, bundled web entry point, packaged permission declarations, no local API address, and zero packaged native libraries. The `--release` flag correctly returned exit 1 for the unsigned bundle. |
| `npm run security:scan` | Passed on web/mobile assets and application source |
| `npm audit --omit=dev` | Passed, zero known runtime vulnerabilities after the targeted lockfile update |
| `npm audit` | Reported three development-only advisories in tar, Vite, and postcss-selector-parser. The tar advisory spans the version range declared by the pinned Capacitor CLI. |
| Upstream `metadata-audit.py` | Both ES and EN draft listings passed on both platforms. The audit checked the draft field values. Live listings and privacy forms remain open. |
| `node client/scripts/verify-mobile-store.mjs` | Passed at 360, 375, and 390 px against the production mobile preview with mocked API responses. Verified login/navigation, consent decline and acceptance, simulated outage feedback, reporting, deletion request submission, and zero horizontal overflow. No Android device was attached. |
| `node client/verify-design-system.mjs` | Failed on existing website selectors for the app navbar, first hero chapter, and Corner Coach Widget. The website check measured zero horizontal overflow at 390 px before it stopped. |
| `npm run mobile:compliance -- --release` | Blocked, exit 2. Demo account, review backend, review notes, screenshots, completed deletion test, privacy labels, and purchase applicability still need attestations. |

## Release status and handoff

- **Google Play.** [Unsigned Android bundle](../android/app/build/outputs/bundle/release/app-release.aab), 7,895,407 bytes. SHA-256 `8419697114894a74b90f796ef211d359fef41cb62f6424b7b22181b1544b7781`. An upload-signed bundle, Play Console app record and Play App Signing configuration, and either Console access or an authorized service account are required for upload. Use Internal Testing first. The Play-app-signing certificate fingerprint is required to publish Digital Asset Links.
- **Apple App Store.** Windows has no Xcode or Apple signing setup. No iOS archive, IPA, or TestFlight upload was produced. Use the Xcode archive/export commands in the runbook with the Apple Developer team and an App Store Connect app record. The public Team ID is required to publish the associated-domain file. [Apple SDK requirement](https://developer.apple.com/support/upcoming-requirements/requirement-20260428a)
- **Both stores.** The website and Render health endpoint responded with HTTP 200. The Render request succeeded on retry after the first timed out. The new account deletion URL, reset route, and both domain-association URLs returned 404 on the public site. Deploy the web/API changes and verify the association files, reviewer login, actual microphone and AI behavior, and the operator’s deletion fulfilment before completing the store privacy forms. Keep native voice gated until the production Gemini data terms and supported audience are confirmed. [Google Gemini terms](https://ai.google.dev/gemini-api/terms)

The [release runbook](mobile-release.md) contains the signing, validation and upload commands, metadata checklist, reviewer notes, and privacy-request fulfilment steps.

## Modified and created files

The list covers source, project files, and documentation. Local SDKs, generated web assets, logs, bundles and the cloned rule pack are ignored.

```text
.app-review-readiness.json
.github/workflows/deploy.yml
.gitignore
PROGRESS.md
android/.gitignore
android/app/.gitignore
android/app/build.gradle
android/app/capacitor.build.gradle
android/app/proguard-rules.pro
android/app/src/androidTest/java/com/getcapacitor/myapp/ExampleInstrumentedTest.java
android/app/src/main/AndroidManifest.xml
android/app/src/main/java/com/teacherivan/app/MainActivity.java
android/app/src/main/res/drawable-v24/ic_launcher_foreground.xml
android/app/src/main/res/drawable/ic_launcher_background.xml
android/app/src/main/res/layout/activity_main.xml
android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml
android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml
android/app/src/main/res/mipmap-hdpi/ic_launcher.png
android/app/src/main/res/mipmap-hdpi/ic_launcher_foreground.png
android/app/src/main/res/mipmap-hdpi/ic_launcher_round.png
android/app/src/main/res/mipmap-mdpi/ic_launcher.png
android/app/src/main/res/mipmap-mdpi/ic_launcher_foreground.png
android/app/src/main/res/mipmap-mdpi/ic_launcher_round.png
android/app/src/main/res/mipmap-xhdpi/ic_launcher.png
android/app/src/main/res/mipmap-xhdpi/ic_launcher_foreground.png
android/app/src/main/res/mipmap-xhdpi/ic_launcher_round.png
android/app/src/main/res/mipmap-xxhdpi/ic_launcher.png
android/app/src/main/res/mipmap-xxhdpi/ic_launcher_foreground.png
android/app/src/main/res/mipmap-xxhdpi/ic_launcher_round.png
android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png
android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png
android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_round.png
android/app/src/main/res/values/ic_launcher_background.xml
android/app/src/main/res/values/strings.xml
android/app/src/main/res/values/styles.xml
android/app/src/main/res/xml/file_paths.xml
android/app/src/test/java/com/getcapacitor/myapp/ExampleUnitTest.java
android/build.gradle
android/capacitor.settings.gradle
android/gradle.properties
android/gradle/wrapper/gradle-wrapper.jar
android/gradle/wrapper/gradle-wrapper.properties
android/gradlew
android/gradlew.bat
android/settings.gradle
android/variables.gradle
capacitor.config.json
client/public/account-deletion/index.html
client/public/account-deletion/style.css
client/public/reset-password/index.html
client/public/reset-password/redirect.js
client/scripts/verify-mobile-store.mjs
client/src/App.tsx
client/src/components/AiConsentDialog.tsx
client/src/components/ClassSchedulerView.tsx
client/src/components/Header.tsx
client/src/components/InlineLessonOralCoach.tsx
client/src/components/LegalModal.tsx
client/src/components/MandatoryGoalsModal.tsx
client/src/components/MobileVoiceCockpit.tsx
client/src/components/MobileWelcome.tsx
client/src/components/NativeLinks.tsx
client/src/components/PrivacyRequests.tsx
client/src/components/StudentAuthModal.tsx
client/src/components/StudentReportModal.tsx
client/src/config/api.ts
client/src/config/mobile.ts
client/src/main.tsx
client/src/modules/audio/audioManager.ts
client/src/modules/audio/personaVoicePlayer.ts
client/src/modules/auth/aiFetch.ts
client/src/modules/auth/authHeaders.ts
client/src/modules/auth/authStore.ts
client/src/modules/auth/tokenService.ts
client/src/modules/conversation/aiConsent.ts
client/src/modules/conversation/conversationStore.ts
client/src/modules/curriculum/paths/businessExecutivePath.ts
client/src/modules/notifications/nativeNotification.ts
client/src/modules/report/reportService.ts
client/src/modules/report/reportStorage.ts
client/src/modules/teaching/instructionBuilder.ts
client/src/modules/theme/ThemeContext.tsx
client/src/utils/analytics.ts
client/src/utils/whatsapp.ts
client/vite.config.ts
docs/mobile-release-report.md
docs/mobile-release.md
ios/.gitignore
ios/App/App.xcodeproj/project.pbxproj
ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/IDEWorkspaceChecks.plist
ios/App/App/App.entitlements
ios/App/App/AppDelegate.swift
ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png
ios/App/App/Assets.xcassets/AppIcon.appiconset/Contents.json
ios/App/App/Assets.xcassets/Contents.json
ios/App/App/Assets.xcassets/Splash.imageset/Contents.json
ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732-1.png
ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732-2.png
ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732.png
ios/App/App/Base.lproj/LaunchScreen.storyboard
ios/App/App/Base.lproj/Main.storyboard
ios/App/App/Info.plist
ios/App/App/PrivacyInfo.xcprivacy
ios/App/App/SceneDelegate.swift
ios/App/App/en.lproj/InfoPlist.strings
ios/App/App/es.lproj/InfoPlist.strings
ios/App/CapApp-SPM/.gitignore
ios/App/CapApp-SPM/Package.swift
ios/App/CapApp-SPM/README.md
ios/App/CapApp-SPM/Sources/CapApp-SPM/CapApp-SPM.swift
ios/debug.xcconfig
package-lock.json
package.json
scripts/check-secrets.mjs
scripts/mobile-associations.mjs
scripts/mobile-compliance.mjs
scripts/verify-mobile-artifact.py
server/src/index.ts
server/src/middleware/mobileAi.ts
server/src/routes/auth.ts
server/src/routes/mobileCompliance.test.ts
server/src/routes/privacy.ts
server/src/routes/token.ts
server/src/services/emailService.ts
server/src/services/userStore.ts
```
