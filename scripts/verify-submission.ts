/**
 * Pre-submission verification script (`npm run check`).
 *
 * Checks the "Keep the name: Decodify" rule, warns on leaked keys or `.env.local`,
 * and runs validate -> typecheck -> test -> build in order.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function readText(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function checkIdentity(): string[] {
  const errors: string[] = [];

  const pkg = JSON.parse(readText('package.json')) as { name?: string };
  if (!pkg.name || !pkg.name.toLowerCase().includes('decodify')) {
    errors.push('package.json "name" must keep "decodify".');
  }

  const indexHtml = readText('index.html');
  const titleMatch = /<title>(.*?)<\/title>/is.exec(indexHtml);
  if (!titleMatch || !titleMatch[1].toLowerCase().includes('decodify')) {
    errors.push('index.html <title> must keep "Decodify".');
  }

  const readme = readText('README.md');
  const firstHeading = readme.split(/\r?\n/).find((line) => line.trim().startsWith('#'));
  if (!firstHeading || !firstHeading.toLowerCase().includes('decodify')) {
    errors.push('README.md top heading must keep "Decodify".');
  }

  const bootScene = readText('src/scenes/BootScene.ts');
  if (!bootScene.includes('DECODIFY')) {
    errors.push('src/scenes/BootScene.ts TitleScene must keep "DECODIFY".');
  }

  return errors;
}

const KEY_PATTERN = /\b(?:sk-[A-Za-z0-9_-]{16,}|gsk_[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,})\b/;

/** `VITE_*` variables are copied into the browser bundle, so none may hold a key. */
function viteKeyVars(): string[] {
  return Object.keys(process.env).filter(
    (name) => /^VITE_.*(KEY|SECRET|TOKEN)/i.test(name) && process.env[name],
  );
}

function scanForSecrets(dir: string): string[] {
  const hits: string[] = [];
  const keyPattern = KEY_PATTERN;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      hits.push(...scanForSecrets(full));
    } else if (/\.(ts|tsx|js|json|html|map)$/i.test(entry.name)) {
      const text = fs.readFileSync(full, 'utf8');
      if (keyPattern.test(text)) {
        hits.push(path.relative(ROOT, full));
      }
    }
  }
  return hits;
}

function runNpmScript(script: string): void {
  console.log(`\n==> Running: npm run ${script}`);
  const result =
    process.platform === 'win32'
      ? spawnSync('cmd.exe', ['/d', '/s', '/c', 'npm.cmd', 'run', script], {
          cwd: ROOT,
          stdio: 'inherit',
        })
      : spawnSync('npm', ['run', script], {
          cwd: ROOT,
          stdio: 'inherit',
        });
  if (result.status !== 0) {
    console.error(`\n[FAIL] npm run ${script} exited with code ${result.status ?? 1}`);
    process.exit(result.status ?? 1);
  }
}

const identityErrors = checkIdentity();
if (identityErrors.length > 0) {
  console.error('[FAIL] Decodify naming rule check failed:');
  for (const err of identityErrors) console.error(`  - ${err}`);
  process.exit(1);
}
console.log('[PASS] Identity check passed ("Decodify" preserved).');

if (fs.existsSync(path.join(ROOT, '.env.local'))) {
  console.warn('[WARN] .env.local exists locally. Do not include secrets in your submission.');
}

const secretHits = [...scanForSecrets(path.join(ROOT, 'src')), ...scanForSecrets(path.join(ROOT, 'api'))];
if (secretHits.length > 0) {
  console.error(`[FAIL] Possible hardcoded API key found in: ${secretHits.join(', ')}`);
  process.exit(1);
}
console.log('[PASS] No hardcoded API keys detected in src/ or api/.');

const leakingVars = viteKeyVars();
if (leakingVars.length > 0) {
  console.error(
    `[FAIL] These VITE_ variables would be baked into the bundle: ${leakingVars.join(', ')}`,
  );
  process.exit(1);
}

for (const script of ['validate', 'typecheck', 'test', 'build']) {
  runNpmScript(script);
}

const distHits = scanForSecrets(path.join(ROOT, 'dist'));
if (distHits.length > 0) {
  console.error(`[FAIL] Possible API key inside the built bundle: ${distHits.join(', ')}`);
  process.exit(1);
}
console.log('[PASS] No API keys inside dist/.');

console.log('\n[PASS] All submission checks passed.');
