#!/usr/bin/env node
/**
 * Repeatable Google Play Store & Mobile Release Preflight Check for Teacher Ivan.
 * Verifies Android Capacitor config, manifest permissions, security/privacy files,
 * placeholder hygiene, gitignore rules, and local AAB build toolchain availability.
 *
 * Usage: npm run release:preflight
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

let failures = 0;
let warnings = 0;

function pass(label, detail = '') {
  console.log(`  [PASS] ${label}${detail ? `: ${detail}` : ''}`);
}

function fail(label, detail = '') {
  failures++;
  console.error(`  [FAIL] ${label}${detail ? `: ${detail}` : ''}`);
}

function warn(label, detail = '') {
  warnings++;
  console.warn(`  [WARN] ${label}${detail ? `: ${detail}` : ''}`);
}

function readRel(relPath) {
  return fs.readFileSync(path.join(root, relPath), 'utf8');
}

function existsRel(relPath) {
  return fs.existsSync(path.join(root, relPath));
}

console.log('\n======================================================');
console.log(' Teacher Ivan — Google Play Store Release Preflight');
console.log('======================================================\n');

// 1. Capacitor & Android Configuration
try {
  const cap = JSON.parse(readRel('capacitor.config.json'));
  if (cap.appId === 'com.teacherivan.app' && cap.webDir === 'client/dist-mobile') {
    pass('Capacitor config', `appId=${cap.appId}, webDir=${cap.webDir}`);
  } else {
    fail('Capacitor config', `Unexpected appId=${cap.appId} or webDir=${cap.webDir}`);
  }
  if (cap.server?.androidScheme === 'https' && cap.server?.cleartext === false) {
    pass('Capacitor HTTPS enforcement', 'androidScheme=https, cleartext=false');
  } else {
    fail('Capacitor HTTPS enforcement', 'Require androidScheme=https and cleartext=false');
  }
} catch (err) {
  fail('Capacitor config readable', err instanceof Error ? err.message : String(err));
}

try {
  const buildGradle = readRel('android/app/build.gradle');
  const varsGradle = readRel('android/variables.gradle');
  const targetMatch = varsGradle.match(/targetSdkVersion\s*=\s*(\d+)/);
  const targetSdk = targetMatch ? Number(targetMatch[1]) : 0;

  if (buildGradle.includes('applicationId "com.teacherivan.app"') && buildGradle.includes('minifyEnabled true')) {
    pass('Android build.gradle', 'applicationId=com.teacherivan.app, minifyEnabled=true');
  } else {
    fail('Android build.gradle', 'Missing expected applicationId or minifyEnabled true');
  }

  if (targetSdk >= 35) {
    pass('Android targetSdkVersion', `API ${targetSdk} (meets 2025/2026 Play requirement >= 35)`);
  } else {
    fail('Android targetSdkVersion', `API ${targetSdk} is below Google Play target SDK requirement`);
  }

  if (buildGradle.includes('MOBILE_BUILD_NUMBER') && buildGradle.includes('MOBILE_MARKETING_VERSION')) {
    pass('Android versioning hooks', 'MOBILE_BUILD_NUMBER & MOBILE_MARKETING_VERSION wired');
  } else {
    warn('Android versioning hooks', 'Static fallback versionCode/versionName in build.gradle');
  }
} catch (err) {
  fail('Android Gradle files', err instanceof Error ? err.message : String(err));
}

// 2. AndroidManifest Permissions & App Links
try {
  const manifest = readRel('android/app/src/main/AndroidManifest.xml');
  const hasInternet = manifest.includes('android.permission.INTERNET');
  const hasMic = manifest.includes('android.permission.RECORD_AUDIO');
  const hasPostNotifications = manifest.includes('android.permission.POST_NOTIFICATIONS');
  const hasNoCleartext = manifest.includes('android:usesCleartextTraffic="false"');
  const hasNoAllowBackup = manifest.includes('android:allowBackup="false"');

  if (hasInternet && hasMic && !hasPostNotifications) {
    pass('Android permissions', 'INTERNET + RECORD_AUDIO declared; POST_NOTIFICATIONS omitted per WebView baseline');
  } else {
    fail('Android permissions', `INTERNET=${hasInternet}, RECORD_AUDIO=${hasMic}, POST_NOTIFICATIONS=${hasPostNotifications}`);
  }

  if (hasNoCleartext && hasNoAllowBackup) {
    pass('Android transport & backup flags', 'usesCleartextTraffic=false, allowBackup=false');
  } else {
    fail('Android transport & backup flags', 'Require usesCleartextTraffic=false and allowBackup=false');
  }
} catch (err) {
  fail('AndroidManifest.xml', err instanceof Error ? err.message : String(err));
}

// 3. Privacy, Legal, AI Consent, Error Boundary & Account Deletion Flows
const requiredGovernanceFiles = [
  'client/src/components/LegalModal.tsx',
  'client/src/components/PrivacyRequests.tsx',
  'client/src/components/AiConsentDialog.tsx',
  'client/src/components/ErrorBoundary.tsx',
  'server/src/routes/privacy.ts',
];
const missingGovernance = requiredGovernanceFiles.filter((f) => !existsRel(f));
if (missingGovernance.length === 0) {
  pass('Policy, consent, deletion & recovery flows', `${requiredGovernanceFiles.length}/${requiredGovernanceFiles.length} modules present`);
} else {
  fail('Policy, consent, deletion & recovery flows', `Missing: ${missingGovernance.join(', ')}`);
}

// 4. Placeholder & Secret Hygiene
const placeholderAssetLinks = 'client/public/.well-known/assetlinks.json';
if (existsRel(placeholderAssetLinks) && readRel(placeholderAssetLinks).includes('REPLACE_WITH_PLAY')) {
  fail('AssetLinks placeholder check', `${placeholderAssetLinks} still contains placeholder fingerprint`);
} else {
  pass('AssetLinks placeholder check', 'No placeholder SHA-256 fingerprint in client/public');
}

const gitignore = readRel('.gitignore');
const requiredIgnores = ['.env', '*.keystore', '*.jks', '*.aab', 'backups/', '*.enc.json'];
const missingIgnores = requiredIgnores.filter((pattern) => !gitignore.includes(pattern));
if (missingIgnores.length === 0) {
  pass('.gitignore release & backup hygiene', 'All keystores, bundles, .env, and encrypted backups excluded');
} else {
  fail('.gitignore release & backup hygiene', `Missing ignore patterns: ${missingIgnores.join(', ')}`);
}

// 5. Manual Readiness & Local AAB Build Toolchain Check
try {
  const readiness = JSON.parse(readRel('.app-review-readiness.json'));
  const openChecks = Object.entries(readiness.checks || {})
    .filter(([, status]) => status !== 'pass')
    .map(([k]) => k);
  if (openChecks.length === 0 && readiness.checked_on) {
    pass('Manual review attestations', `All verified on ${readiness.checked_on}`);
  } else {
    warn('Manual review attestations', `Open in .app-review-readiness.json: ${openChecks.join(', ')}`);
  }
} catch (err) {
  warn('Manual review attestations', err instanceof Error ? err.message : String(err));
}

let hasJava = false;
try {
  execSync('java -version', { stdio: 'ignore' });
  hasJava = true;
} catch {}
const hasAndroidSdk = Boolean(process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT);
if (hasJava && hasAndroidSdk) {
  pass('Local Android AAB toolchain', 'JDK and ANDROID_HOME/ANDROID_SDK_ROOT detected');
} else {
  warn('Local Android AAB toolchain', `JDK=${hasJava}, ANDROID_SDK=${hasAndroidSdk} (run ./gradlew bundleRelease on CI or Android Studio machine with PLAY_UPLOAD_* keystore vars)`);
}

console.log(`\nPreflight summary: ${failures} failure(s), ${warnings} manual/environment warning(s).\n`);
if (failures > 0) {
  process.exit(1);
}
