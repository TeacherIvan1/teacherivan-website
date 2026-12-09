# Teacher Ivan mobile release runbook

The Android application ID and iOS bundle identifier are `com.teacherivan.app`. Both projects bundle the Vite mobile build. Use the website release workflow for the website and deploy the Render API before testing either installed app.

## Prepare the review build

1. Use Node 22 or later, Git Bash on Windows or Bash on macOS/Linux, and Python 3. The repository command clones the pinned upstream guard into the ignored `reference-repos/app-store-compliance/` checkout if needed. The checkout can also be created with the commands below. [Upstream guard and review checklist](https://github.com/mjmirza/app-store-compliance/tree/ad37ccff08d6aeb3d0eb7eeb8ab4e8145412eade)
2. Deploy the backend changes and verify login, recovery mail, deletion requests and AI reports on a test deployment or the production review backend. Configure the existing SMTP, Resend, or email webhook transport and optionally set `PRIVACY_REQUEST_EMAIL` to the monitored operator inbox. For the existing webhook transport, handle `privacy_request` and `ai_content_report` as well as `password_reset`. A 2xx webhook response must mean the request was accepted durably.
3. Review the Gemini project and territories before setting `MOBILE_AI_ENABLED=true` on Render. The native origin gate defaults to disabled and also requires a signed-in adult and explicit consent. Verify that the configured Google terms cover personal voice and transcripts, review countries, and target audience. Google prohibits sending personal, sensitive, or confidential information to Unpaid Services and limits access by minors. Keep voice unavailable until those conditions are resolved under the existing service arrangement. The upload candidate and reviewer account must expose the same features that will ship. [Gemini API Additional Terms](https://ai.google.dev/gemini-api/terms)
4. Create a dedicated adult test user with a working email/username and password, synthetic progress, and an eligible sample booking or suitable test class entitlement. Keep credentials in App Review Information and Play Console App access only. Verify the same credentials on both release builds. Use a separate disposable account for deletion testing and leave the review account active through review.
5. Confirm the store billing treatment of existing paid digital entitlements. Native onboarding has no purchase or upgrade CTA. Publish digital paid tiers only after confirming that the applicable policy permits the proposed existing-account-only access, or implementing the required store billing. Describe online 1-on-1 appointments separately from digital voice and lessons. [Apple payments guidelines](https://developer.apple.com/app-store/review/guidelines/#payments) · [Google Play payments policy](https://support.google.com/googleplay/android-developer/answer/9858738)

```sh
npm ci
git clone https://github.com/mjmirza/app-store-compliance reference-repos/app-store-compliance
git -C reference-repos/app-store-compliance checkout --detach ad37ccff08d6aeb3d0eb7eeb8ab4e8145412eade
npm run mobile:prepare
```

Skip the two Git commands when the pinned checkout is already available. `mobile:prepare` runs the upstream source guard and privacy-manifest validator, runs the secret scanner, builds and checks the mobile assets, and syncs both native projects. An upstream release finding can still permit a local verification build. Before upload, fill in each verified item in `.app-review-readiness.json`, record the build and check date, and run `npm run mobile:compliance -- --release`. Supply an individual reason for a check marked `n/a`. Investigate the guard’s high findings using the exact build and evidence.

## Publish and verify account and recovery links

Set repository variables `MOBILE_APPLE_TEAM_ID` (public Apple Developer Team ID) and `MOBILE_ANDROID_SIGNING_SHA256` (the Play **app signing certificate** fingerprint, from Play Console App integrity). Run the existing Deploy to GitHub Pages workflow. It generates the two `.well-known` files. Check that both endpoints return HTTPS 200 with valid JSON and without a redirect. If the origin serves the Apple file as an attachment or with an unsuitable media type, configure the hosting/CDN response to return `application/json`. Then open both links from another app on a signed iPhone and on a Play-installed Android device. Confirm the website still works without the app installed.

```sh
curl -fsS -D - https://teacherivan.com/.well-known/apple-app-site-association
curl -fsS -D - https://teacherivan.com/.well-known/assetlinks.json
adb shell pm verify-app-links --re-verify com.teacherivan.app
adb shell pm get-app-links com.teacherivan.app
```

[Apple Associated Domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains) · [Android App Links verification](https://developer.android.com/training/app-links/verify-applinks)

Use [Privacy](https://teacherivan.com/#privacy), [Terms](https://teacherivan.com/#terms), [Cookies](https://teacherivan.com/#cookies), and [Account deletion](https://teacherivan.com/account-deletion/) as the public URLs. Verify the account deletion page and in-app Privacy are reachable before using the URLs in store forms.

## Android and Google Play Internal Testing

Install JDK 21 and the Android SDK Platform for API 36, Build Tools and platform-tools. Set `JAVA_HOME` and `ANDROID_HOME`. The Gradle wrapper uses Android Gradle Plugin 8.13 and Gradle 8.14.3. Start with build number 1 for a new Play record and use a greater number than any previously uploaded version thereafter. [Play target API requirement](https://support.google.com/googleplay/android-developer/answer/11926878) · [Android 16 KB compatibility](https://developer.android.com/guide/practices/page-sizes)

1. In Play Console, create/open Teacher Ivan, complete developer identity and package verification as applicable, and configure [Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756). Keep the upload keystore outside the repository. Supply `PLAY_UPLOAD_KEYSTORE` as its absolute path, `PLAY_UPLOAD_STORE_PASSWORD`, `PLAY_UPLOAD_KEY_ALIAS`, and `PLAY_UPLOAD_KEY_PASSWORD` from a local secret manager or CI secrets. Gradle signs only when all four variables are supplied. Omit all four to build locally for inspection.
2. Set the public version variables `MOBILE_MARKETING_VERSION` and `MOBILE_BUILD_NUMBER` as needed. With [bundletool](https://github.com/google/bundletool/releases) downloaded outside the tracked repository, run the commands below from the root.

```sh
npm run mobile:prepare
bash android/gradlew -p android :app:bundleRelease --console=plain --no-daemon
npm run mobile:verify-artifact -- android android/app/build/outputs/bundle/release/app-release.aab --bundletool "$BUNDLETOOL_JAR" --release
npm run mobile:compliance -- --release
```

In PowerShell, use `./android/gradlew.bat -p android :app:bundleRelease --console=plain --no-daemon` and `$env:BUNDLETOOL_JAR`. The artifact verifier accepts an unsigned AAB without `--release` for local inspection.

3. For the first release, use **Test and release → Testing → Internal testing → Create new release**. Upload the signed AAB, save the release, review the detected app version and issues, then start rollout to the internal tester list. Confirm the version in App Bundle Explorer, install from the tester opt-in link, and test on a physical device. [Play release workflow](https://support.google.com/googleplay/android-developer/answer/9859348) · [Internal testing](https://support.google.com/googleplay/android-developer/answer/9845334)
4. For later automated internal builds, enable the Android Publisher API and grant the service account permission to release to testing tracks for this app. Keep its JSON key outside the repository. On a machine with Fastlane installed, use the command below. Check the committed version and track in Console before distributing the opt-in link. A qualifying new personal account also needs a closed test with at least 12 opted-in testers for 14 consecutive days before production access. [Fastlane Supply](https://docs.fastlane.tools/actions/supply/) · [Personal account testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465)

```sh
fastlane supply --package_name com.teacherivan.app --track internal --release_status completed \
  --aab android/app/build/outputs/bundle/release/app-release.aab \
  --json_key "$PLAY_SERVICE_ACCOUNT_JSON" --skip_upload_metadata --skip_upload_images \
  --skip_upload_screenshots --skip_upload_changelogs
```

## iOS and TestFlight

Use macOS with Xcode 26 or later and the iOS 26 SDK or later. The minimum device OS is iOS 15. For uploads starting April 2027 use the iOS 27 SDK or later. In the Apple Developer portal, register the explicit bundle ID with Associated Domains, create the App Store Connect app, and configure the team’s Apple Distribution signing and profiles. To use automatic provisioning below, sign into that team in Xcode and supply the public `APPLE_TEAM_ID`. [Apple SDK minimums](https://developer.apple.com/support/upcoming-requirements/requirement-20260428a) · [2027 SDK requirements](https://developer.apple.com/app-store/submitting/)

```sh
xcodebuild -version
xcrun --sdk iphoneos --show-sdk-version
npm run mobile:prepare
mkdir -p output/mobile
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$PWD/output/mobile/TeacherIvan.xcarchive" \
  -allowProvisioningUpdates DEVELOPMENT_TEAM="$APPLE_TEAM_ID" \
  MARKETING_VERSION="${MOBILE_MARKETING_VERSION:-1.0.0}" CURRENT_PROJECT_VERSION="${MOBILE_BUILD_NUMBER:-1}" archive
npm run mobile:verify-artifact -- ios output/mobile/TeacherIvan.xcarchive --release
npm run mobile:compliance -- --release
cat > output/mobile/ExportOptions.plist <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string>
<key>signingStyle</key><string>automatic</string>
<key>teamID</key><string>$APPLE_TEAM_ID</string>
<key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
EOF
xcodebuild -exportArchive -archivePath "$PWD/output/mobile/TeacherIvan.xcarchive" \
  -exportPath "$PWD/output/mobile/testflight" -exportOptionsPlist "$PWD/output/mobile/ExportOptions.plist" \
  -allowProvisioningUpdates
find output/mobile/testflight -name '*.ipa' -print
```

Upload the exported IPA in Transporter, or set `IOS_IPA` to the IPA path and use App Store Connect API credentials. Install the `AuthKey_<key-id>.p8` outside the project in the directory indicated by `xcrun altool --help`. Keep the issuer/key values out of logs and the private key out of Git.

```sh
xcrun altool --validate-app -t ios -f "$IOS_IPA" --apiKey "$ASC_KEY_ID" --apiIssuer "$ASC_ISSUER_ID"
xcrun altool --upload-app -t ios -f "$IOS_IPA" --apiKey "$ASC_KEY_ID" --apiIssuer "$ASC_ISSUER_ID"
```

Wait for processing in **App Store Connect → Teacher Ivan → TestFlight**, answer any encryption prompt based on the archived dependencies, then assign the processed build to the internal group. For external testers, submit the build for Beta App Review when prompted. [Apple build uploads](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds) · [TestFlight](https://developer.apple.com/testflight/)

## Store metadata and review notes

| Field | ES | EN |
| --- | --- | --- |
| Name | Teacher Ivan | Teacher Ivan |
| Apple subtitle | Práctica de inglés | English practice |
| Play short description | Practica inglés, sigue tu ruta y gestiona tus clases individuales. | Practice English, follow your learning map, and manage one-on-one classes. |
| Description draft | Sigue tu ruta de inglés y gestiona tus clases individuales. | Follow your English learning map and manage one-on-one classes. |
| Release notes | Ruta de aprendizaje y agenda de clases con controles de privacidad. | Learning map and class scheduling with privacy controls. |

- Use the public URLs above and support contact `ivan@teacherivan.com`. Capture current iPhone, iPad, and Android screenshots from signed builds. Show the learning map, voice session if approved and active, and the schedule. Set the relevant education category and truthful age/content ratings, audience, ads declaration, availability, developer/trader verification, privacy forms, and export compliance.
- For Apple App Privacy and Play Data Safety compare signed build traffic with the following inventory. Account ID, username, name, email, phone, country, date of birth, learning goals/progress, and class reservations are linked to the account. Google Sheets stores the coaching roster and reservations. Calendar and Meet process invitations and appointments. Report text and account privacy requests go through the existing email provider. Enabled Gemini features send audio, transcripts, and relevant exercise text. The installed app keeps reports in memory, uses no native ad/tracking SDK, and displays in-app reminders without requesting OS notification permission. Confirm Google Fonts network behavior, optional backup services, diagnostic data, Google processing roles, retention, and any applicable exemptions before selecting store form answers. [Apple privacy details](https://developer.apple.com/app-store/app-privacy-details/) · [Play Data Safety](https://support.google.com/googleplay/android-developer/answer/10787469)
- In review notes give the private reviewer credentials and test steps. Sign in → **Map / Mapa** for lesson progress. **Voice Lab / Voz 24/7** → select Teacher Ivan or Emma → tap microphone → read and accept the Google Gemini disclosure → grant microphone access. Decline once and retry. In the Voice Lab tap **Report AI content / Reportar contenido de IA** and submit a test report. **Classes / Agendar** shows the booking workflow and a scheduled Google Meet link when applicable. **Menu → Delete my account / Eliminar mi cuenta** submits an authenticated deletion request. Use the disposable account for this flow. Explain the enabled AI features and any region/age limitations.

## Fulfil privacy requests before marking review ready

Assign the monitored privacy inbox to an operator and approve a published completion window. Verify ownership using the authenticated request or follow up at the account address. For deletion, identify the account by its internal ID, revoke access, remove its profile, learning data and class reservations from active server data, the private Sheets roster and booking tabs, and applicable Calendar/Meet records. Reconcile configured backups, administrator browser vaults and any recovery copies before resuming synchronization, so older records cannot restore the account. Remove the account from other applicable providers/records within their supported controls. Keep only data subject to a documented legal retention period and tell the user what is retained and for how long. Confirm by email once completed, then verify with a disposable account that the old login, bearer, and relevant data stay gone after sync and restart. The form accepts a request for operator processing. [Apple account deletion guidelines](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/) · [Google Play account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111)
