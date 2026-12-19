import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

let passed = 0;
let failed = 0;

function pass(name, detail = '') {
  passed += 1;
  console.log(`PASS: ${name}${detail ? ` (${detail})` : ''}`);
}

function fail(name, detail) {
  failed += 1;
  console.error(`FAIL: ${name} -> ${detail}`);
}

function collectFiles(dirPath, extensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'])) {
  if (!fs.existsSync(dirPath)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      results.push(...collectFiles(fullPath, extensions));
    } else if (extensions.has(path.extname(entry.name))) {
      results.push(fullPath);
    }
  }
  return results;
}

// 1. Check for hardcoded Firebase/Google/GitHub/OpenAI keys in src/ and scripts/
function checkHardcodedSecrets() {
  const secretPatterns = [
    { name: 'Google/Firebase API key', regex: /\bAIza[0-9A-Za-z_-]{20,}/g },
    { name: 'GitHub classic PAT', regex: /\bghp_[0-9A-Za-z]{20,}/g },
    { name: 'GitHub OAuth token', regex: /\bgho_[0-9A-Za-z]{20,}/g },
    { name: 'GitHub fine-grained PAT', regex: /\bgithub_pat_[0-9A-Za-z_]{20,}/g },
    { name: 'OpenAI/Secret key', regex: /\bsk-[0-9A-Za-z]{20,}/g },
    { name: 'Private key block', regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
    { name: 'Slack bot token', regex: /\bxoxb-[0-9A-Za-z-]{10,}/g },
    { name: 'AWS access key ID', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  ];

  const files = [
    ...collectFiles(path.join(ROOT_DIR, 'src')),
    ...collectFiles(path.join(ROOT_DIR, 'scripts')),
  ];

  const findings = [];
  for (const filePath of files) {
    const content = fs.readFileSync(filePath, 'utf8');
    for (const pattern of secretPatterns) {
      pattern.regex.lastIndex = 0;
      if (pattern.regex.test(content)) {
        findings.push(`${path.relative(ROOT_DIR, filePath)} (${pattern.name})`);
      }
    }
  }

  if (findings.length === 0) {
    pass('No hardcoded secrets in src/ or scripts/', `${files.length} files scanned`);
  } else {
    fail('No hardcoded secrets in src/ or scripts/', `Found in: ${findings.join(', ')}`);
  }
}

// 2. Verify .env.local is not tracked by git ls-files
function checkGitEnvTracking() {
  try {
    const output = execSync('git ls-files', { cwd: ROOT_DIR, encoding: 'utf8' });
    const tracked = output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    const forbiddenEnvFiles = tracked.filter((file) => {
      const base = path.basename(file);
      return base === '.env.local' || (base.startsWith('.env') && base !== '.env.example');
    });

    if (forbiddenEnvFiles.length === 0) {
      pass('.env.local and secret .env* files are not tracked by git');
    } else {
      fail('.env.local and secret .env* files are not tracked by git', `Tracked: ${forbiddenEnvFiles.join(', ')}`);
    }
  } catch (err) {
    fail('.env.local and secret .env* files are not tracked by git', err.message);
  }
}

// 3. Verify firestore.rules enforces isSignedIn() on all write rules (create, update, delete)
function checkFirestoreRules() {
  const rulesPath = path.join(ROOT_DIR, 'firestore.rules');
  if (!fs.existsSync(rulesPath)) {
    fail('firestore.rules write auth enforcement', 'firestore.rules not found');
    return;
  }

  const content = fs.readFileSync(rulesPath, 'utf8');

  // Extract helper function bodies so we can verify helpers that wrap isSignedIn()
  const helperBodies = new Map();
  const fnRegex = /function\s+([a-zA-Z0-9_]+)\s*\([^)]*\)\s*\{([\s\S]*?)\}/g;
  let fnMatch;
  while ((fnMatch = fnRegex.exec(content)) !== null) {
    helperBodies.set(fnMatch[1], fnMatch[2]);
  }

  function expressionEnforcesSignedIn(expr, visited = new Set()) {
    if (/\bisSignedIn\s*\(\s*\)/.test(expr)) return true;
    for (const [fnName, fnBody] of helperBodies.entries()) {
      if (visited.has(fnName)) continue;
      if (new RegExp(`\\b${fnName}\\s*\\(`).test(expr)) {
        visited.add(fnName);
        if (expressionEnforcesSignedIn(fnBody, visited)) {
          return true;
        }
      }
    }
    return false;
  }

  const allowRegex = /allow\s+([^:]+):\s*if\s+([^;]+);/g;
  const writeOps = new Set(['write', 'create', 'update', 'delete']);
  const violations = [];
  let checkedCount = 0;

  let match;
  while ((match = allowRegex.exec(content)) !== null) {
    const ops = match[1]
      .split(',')
      .map((op) => op.trim())
      .filter(Boolean);
    const condition = match[2].trim();

    const hasWriteOp = ops.some((op) => writeOps.has(op));
    if (!hasWriteOp) continue;

    checkedCount += 1;

    // Explicit deny-all (`if false`) is safe
    if (condition === 'false') continue;

    // Split only on top-level `||` (outside parentheses) so nested `(a || b)` doesn't break
    function splitTopLevelOr(expr) {
      const parts = [];
      let depth = 0;
      let start = 0;
      for (let i = 0; i < expr.length; i += 1) {
        const ch = expr[i];
        if (ch === '(') depth += 1;
        else if (ch === ')') depth = Math.max(0, depth - 1);
        else if (depth === 0 && ch === '|' && expr[i + 1] === '|') {
          parts.push(expr.slice(start, i).trim());
          i += 1;
          start = i + 1;
        }
      }
      parts.push(expr.slice(start).trim());
      return parts.filter(Boolean);
    }

    // For top-level `||` branches, every branch must enforce isSignedIn()
    const branches = splitTopLevelOr(condition);
    const allBranchesSignedIn = branches.every((branch) => expressionEnforcesSignedIn(branch));
    if (!allBranchesSignedIn) {
      violations.push(`allow ${match[1].trim()}: if ${condition}`);
    }
  }

  if (checkedCount === 0) {
    fail('firestore.rules write auth enforcement', 'No write rules found');
  } else if (violations.length === 0) {
    pass('firestore.rules enforces isSignedIn() on all write rules', `${checkedCount} write rules verified`);
  } else {
    fail('firestore.rules write auth enforcement', `Unprotected rules: ${violations.join(' | ')}`);
  }
}

// 4. Verify vercel.json includes required security headers
function checkVercelHeaders() {
  const vercelPath = path.join(ROOT_DIR, 'vercel.json');
  if (!fs.existsSync(vercelPath)) {
    fail('vercel.json security headers', 'vercel.json not found');
    return;
  }

  try {
    const config = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));
    const headerKeys = new Set();
    for (const rule of config.headers ?? []) {
      for (const h of rule.headers ?? []) {
        if (h?.key && h?.value) {
          headerKeys.add(h.key);
        }
      }
    }

    const requiredHeaders = [
      'Content-Security-Policy',
      'X-Frame-Options',
      'X-Content-Type-Options',
      'Strict-Transport-Security',
      'Referrer-Policy',
      'Permissions-Policy',
    ];

    const missing = requiredHeaders.filter((key) => !headerKeys.has(key));
    if (missing.length === 0) {
      pass('vercel.json includes all required security headers', requiredHeaders.join(', '));
    } else {
      fail('vercel.json security headers', `Missing: ${missing.join(', ')}`);
    }
  } catch (err) {
    fail('vercel.json security headers', err.message);
  }
}

// 5. Verify sanitizeText & sanitizeSafeUrl in src/utils/security.ts
function checkSecurityUtils() {
  const securityTsPath = path.join(ROOT_DIR, 'src', 'utils', 'security.ts');
  if (!fs.existsSync(securityTsPath)) {
    fail('src/utils/security.ts sanitization & URL validation', 'File not found');
    return;
  }

  try {
    const source = fs.readFileSync(securityTsPath, 'utf8');
    const transpiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
      },
    });

    const mod = { exports: {} };
    const sandbox = {
      module: mod,
      exports: mod.exports,
      URL,
      Map,
      Set,
      Date,
      JSON,
      Math,
      Number,
      Array,
      window: undefined,
    };
    vm.runInNewContext(transpiled.outputText, sandbox, { filename: 'security.ts' });

    const { sanitizeText, sanitizeSafeUrl } = mod.exports;
    if (typeof sanitizeText !== 'function' || typeof sanitizeSafeUrl !== 'function') {
      fail('src/utils/security.ts exports', 'sanitizeText or sanitizeSafeUrl missing');
      return;
    }

    const errors = [];

    const scriptResult = sanitizeText('<script>alert("xss")</script>Hello <b>world</b>');
    if (scriptResult.includes('<script>') || scriptResult.includes('alert("xss")') || scriptResult.includes('<b>')) {
      errors.push(`sanitizeText failed on <script>/HTML: "${scriptResult}"`);
    }

    const jsTextResult = sanitizeText('javascript:alert(1)');
    if (jsTextResult.toLowerCase().includes('javascript:')) {
      errors.push(`sanitizeText failed on javascript:: "${jsTextResult}"`);
    }

    const dataTextResult = sanitizeText('data:text/html,<script>alert(1)</script>');
    if (dataTextResult.toLowerCase().includes('data:text/html') || dataTextResult.includes('<script>')) {
      errors.push(`sanitizeText failed on data:text/html: "${dataTextResult}"`);
    }

    const svgDataTextResult = sanitizeText('data:image/svg+xml,<svg onload=alert(1)>');
    if (svgDataTextResult.toLowerCase().includes('data:image/svg+xml') || svgDataTextResult.includes('<svg')) {
      errors.push(`sanitizeText failed on data:image/svg+xml: "${svgDataTextResult}"`);
    }

    if (sanitizeSafeUrl('javascript:alert(1)') !== null) {
      errors.push('sanitizeSafeUrl allowed javascript: URL');
    }
    if (sanitizeSafeUrl('JavaScript:alert(1)') !== null) {
      errors.push('sanitizeSafeUrl allowed mixed-case JavaScript: URL');
    }
    if (sanitizeSafeUrl('data:text/html,<script>alert(1)</script>') !== null) {
      errors.push('sanitizeSafeUrl allowed data: URL');
    }
    if (sanitizeSafeUrl('vbscript:msgbox(1)') !== null) {
      errors.push('sanitizeSafeUrl allowed vbscript: URL');
    }
    if (sanitizeSafeUrl('https://github.com/krunvermaa/DevGraveyard') !== 'https://github.com/krunvermaa/DevGraveyard') {
      errors.push('sanitizeSafeUrl rejected valid https:// URL');
    }

    if (errors.length === 0) {
      pass('src/utils/security.ts blocks <script>, javascript:, and data: payloads');
    } else {
      fail('src/utils/security.ts sanitization & URL validation', errors.join('; '));
    }
  } catch (err) {
    fail('src/utils/security.ts sanitization & URL validation', err.message);
  }
}

console.log('Running DevGraveyard (CEMETERY) security checks...\n');
checkHardcodedSecrets();
checkGitEnvTracking();
checkFirestoreRules();
checkVercelHeaders();
checkSecurityUtils();

console.log(`\nSecurity check summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
