import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const upstream = path.join(root, 'reference-repos', 'app-store-compliance');
const revision = 'ad37ccff08d6aeb3d0eb7eeb8ab4e8145412eade';
const strict = process.argv.includes('--release');
const prebuild = process.argv.includes('--prebuild');

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, ...options });
  if (result.error) throw result.error;
  return result;
}

function checked(command, args, options) {
  const result = run(command, args, options);
  if (result.status !== 0) throw new Error(`${command} exited ${result.status ?? result.signal}. ${result.stderr ?? ''}`);
  return result.stdout;
}

function main() {
  checked('git', ['check-ignore', '--quiet', 'reference-repos/app-store-compliance']);
  checked('git', ['check-ignore', '--quiet', 'media-pipeline/package.json']);
  if (!existsSync(path.join(upstream, '.git'))) {
    checked('git', ['clone', 'https://github.com/mjmirza/app-store-compliance', upstream]);
    checked('git', ['-C', upstream, 'checkout', '--detach', revision]);
  }
  if (checked('git', ['-C', upstream, 'rev-parse', 'HEAD']).trim() !== revision ||
      checked('git', ['-C', upstream, 'status', '--porcelain']).trim()) {
    throw new Error(`Use a clean compliance checkout at ${revision} in reference-repos/app-store-compliance.`);
  }

  const winBash = path.join(process.env.ProgramFiles ?? 'C:/Program Files', 'Git', 'bin', 'bash.exe');
  const bash = process.env.MOBILE_BASH || (process.platform === 'win32' && existsSync(winBash) ? winBash : 'bash');
  const py = process.env.MOBILE_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  checked(py, ['--version']);
  checked(bash, ['-c', 'command -v python3 >/dev/null && python3 --version']);
  checked(process.execPath, ['scripts/check-secrets.mjs'], { stdio: 'inherit' });
  checked(py, [
    path.join(upstream, 'scripts', 'validate-privacy-manifest.py'),
    'ios/App/App/PrivacyInfo.xcprivacy',
  ], { stdio: 'inherit' });

  // The workspace contains other apps. Only include current Teacher Ivan release inputs.
  const scope = [
    '.app-review-readiness.json', 'capacitor.config.json', 'package.json', 'client/src',
    'server/src', 'android', 'ios',
  ];
  const files = checked('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...scope]);
  const staging = mkdtempSync(path.join(tmpdir(), 'teacherivan-compliance-'));
  try {
    for (const relative of new Set(files.split('\0').filter(Boolean))) {
      if (!/\.(?:json|[cm]?js|jsx|tsx?|swift|plist|entitlements|xcprivacy|pbxproj|xcconfig|kts|gradle|java|kt|xml|strings)$/i.test(relative)) continue;
      const source = path.join(root, relative);
      if (!existsSync(source)) continue;
      const target = path.join(staging, relative);
      mkdirSync(path.dirname(target), { recursive: true });
      copyFileSync(source, target);
    }
    const env = { ...process.env };
    delete env.APP_STORE_GUARD_OK;
    delete env.APP_STORE_GUARD_REQUIRE_READINESS;
    if (strict) env.APP_STORE_GUARD_REQUIRE_READINESS = '1';
    env.BABEL_PARSER_DIR ??= path.join(root, 'node_modules', '@babel', 'parser').replaceAll('\\', '/');
    const guard = run(bash, [path.join(upstream, 'agent-os/hooks/app-store-compliance-guard.sh').replaceAll('\\', '/'), '.'], {
      cwd: staging,
      env,
    });
    process.stdout.write(guard.stdout ?? '');
    process.stderr.write(guard.stderr ?? '');
    const output = `${guard.stdout ?? ''}\n${guard.stderr ?? ''}`;
    if (!output.includes('NOT CHECKED.') && guard.status === 0 && /^CLEAR\./m.test(output)) return;
    if (prebuild && !strict && [0, 2].includes(guard.status) && !output.includes('NOT CHECKED.')) {
      console.log('Source audit has release findings. Building verification artifacts only.');
      return;
    }
    process.exitCode = guard.status || 2;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
