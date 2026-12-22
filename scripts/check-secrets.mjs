import fs from 'fs';
import path from 'path';

/**
 * Secret & Sensitive Information Security Scanner
 * Scans codebase files (client/src, client/dist, server/src) for exposed keys, credentials, or secrets.
 * MITRE ATT&CK: T1552 (Unsecured Credentials), DevSecOps Gate
 */

const TARGET_DIRECTORIES = [
  path.resolve(process.cwd(), 'client/src'),
  path.resolve(process.cwd(), 'server/src'),
  path.resolve(process.cwd(), 'client/dist'),
  path.resolve(process.cwd(), 'client/dist-mobile'),
  path.resolve(process.cwd(), 'android/app/src/main'),
  path.resolve(process.cwd(), 'ios/App/App'),
];

const FORBIDDEN_PATTERNS = [
  {
    name: 'Google API Key',
    regex: /AIzaSy[A-Za-z0-9_-]{33}/,
  },
  {
    name: 'OpenAI / Generic Secret Key',
    regex: /sk-[A-Za-z0-9]{32,}/,
  },
  {
    name: 'GitHub Personal Access Token',
    regex: /ghp_[A-Za-z0-9]{36}/,
  },
  {
    name: 'AWS Access Key ID',
    regex: /AKIA[0-9A-Z]{16}/,
  },
  {
    name: 'Plaintext Admin Password in Code',
    regex: /(?:password|passwd|pwd)\s*[:=]\s*['"]IvanAdmin2026!['"]/i,
    ignoreIn: [/test/i],
  },
  {
    name: 'Private key material',
    regex: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----(?:\r?\n|\\n)[A-Za-z0-9+/=]{12,}/,
  },
  {
    name: 'Hardcoded credential assignment',
    regex: /\b(?:GEMINI_API_KEY|GOOGLE_CLIENT_SECRET|SMTP_PASS|JWT_SECRET|BACKUP_ENCRYPTION_KEY|RESEND_API_KEY)\s*[:=]\s*['"][A-Za-z0-9_!@#$%^*./+-]{16,}['"]/,
    ignoreIn: [/\.test\.[cm]?ts$/i],
  },
];

const IGNORE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.mp3', '.mp4', '.ico', '.woff', '.woff2'];
const SECRET_FILE = /^(?:\.env(?:\.|$)|credentials.*\.json$)|\.(?:jks|keystore|p8|p12|pem|key|mobileprovision)$/i;

let violationsFound = 0;

function scanDirectory(dir) {
  if (!fs.existsSync(dir)) return;

  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '.git') {
        scanDirectory(fullPath);
      }
      continue;
    }

    if (SECRET_FILE.test(entry.name)) {
      console.error(`[SECURITY ERROR] Secret filename in: ${path.relative(process.cwd(), fullPath)}`);
      violationsFound++;
      continue;
    }

    const ext = path.extname(entry.name).toLowerCase();
    if (IGNORE_EXTENSIONS.includes(ext)) continue;

    try {
      const content = fs.readFileSync(fullPath, 'utf8');

      for (const rule of FORBIDDEN_PATTERNS) {
        if (rule.ignoreIn && rule.ignoreIn.some((pattern) => pattern.test(fullPath))) {
          continue;
        }

        const match = content.match(rule.regex);
        if (match) {
          console.error(`[SECURITY ERROR] ${rule.name} detected in: ${path.relative(process.cwd(), fullPath)}`);
          violationsFound++;
        }
      }
    } catch {
      // Ignore binary or unreadable files
    }
  }
}

console.log('\n======================================================');
console.log(' Starting Security & Secrets Scanner...');
console.log(' Scanning paths:', TARGET_DIRECTORIES.map((p) => path.relative(process.cwd(), p)).join(', '));
console.log('======================================================\n');

for (const targetDir of TARGET_DIRECTORIES) {
  scanDirectory(targetDir);
}

if (violationsFound > 0) {
  console.error(`\nFAILED: Found ${violationsFound} sensitive secret violations in scanned files.\n`);
  process.exit(1);
} else {
  console.log('PASSED: Zero exposed API keys, tokens, or plaintext credentials found.\n');
  process.exit(0);
}
