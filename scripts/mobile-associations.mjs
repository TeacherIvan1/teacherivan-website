import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const team = process.env.MOBILE_APPLE_TEAM_ID?.trim();
const fingerprint = process.env.MOBILE_ANDROID_SIGNING_SHA256?.trim().toUpperCase();
const output = new URL('../client/dist/.well-known/', import.meta.url);
const paths = ['/account-deletion', '/account-deletion/', '/reset-password', '/reset-password/'];
const appId = 'com.teacherivan.app';

if (team && !/^[A-Z0-9]{10}$/.test(team)) throw new Error('MOBILE_APPLE_TEAM_ID must be a 10-character Apple Team ID.');
if (fingerprint && !/^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(fingerprint)) {
  throw new Error('MOBILE_ANDROID_SIGNING_SHA256 must be the colon-separated SHA-256 fingerprint from Play App Signing.');
}

function publish(name, value) {
  mkdirSync(fileURLToPath(output), { recursive: true });
  writeFileSync(new URL(name, output), `${JSON.stringify(value, null, 2)}\n`);
}

if (team) publish('apple-app-site-association', { applinks: { apps: [], details: [{ appID: `${team}.${appId}`, paths }] } });
if (fingerprint) publish('assetlinks.json', [{
  relation: ['delegate_permission/common.handle_all_urls'],
  target: { namespace: 'android_app', package_name: appId, sha256_cert_fingerprints: [fingerprint] },
}]);
console.log(`Domain association files generated: iOS=${Boolean(team)} Android=${Boolean(fingerprint)}`);
