#!/usr/bin/env node
/**
 * Initialize a new design-review round inside <project>/.design-review/
 * and keep .design-review/ out of git status via .git/info/exclude.
 */
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) args[k] = true;
      else { args[k] = next; i++; }
    }
  }
  return args;
}

function ensureGitExclude(projectDir) {
  const gitDir = path.join(projectDir, '.git');
  if (!fs.existsSync(gitDir) || !fs.statSync(gitDir).isDirectory()) return false;
  const infoDir = path.join(gitDir, 'info');
  fs.mkdirSync(infoDir, { recursive: true });
  const excludeFile = path.join(infoDir, 'exclude');
  const existing = fs.existsSync(excludeFile) ? fs.readFileSync(excludeFile, 'utf8') : '';
  const lines = existing.split(/\r?\n/).map((l) => l.trim());
  if (!lines.includes('.design-review/') && !lines.includes('.design-review')) {
    const prefix = existing && !existing.endsWith('\n') ? '\n' : '';
    fs.writeFileSync(excludeFile, `${existing}${prefix}.design-review/\n`, 'utf8');
  }
  return true;
}

function copyDirFiles(src, dst) {
  if (!fs.existsSync(src)) return 0;
  let count = 0;
  for (const name of fs.readdirSync(src)) {
    const srcPath = path.join(src, name);
    if (fs.statSync(srcPath).isFile()) {
      fs.copyFileSync(srcPath, path.join(dst, name));
      count++;
    }
  }
  return count;
}

function extractPriorIssues(prevRoundDir) {
  const fbPath = path.join(prevRoundDir, 'feedback.json');
  if (!fs.existsSync(fbPath)) return {};
  try {
    const fb = JSON.parse(fs.readFileSync(fbPath, 'utf8'));
    let prevSession = null;
    const prevSessPath = path.join(prevRoundDir, 'session.json');
    if (fs.existsSync(prevSessPath)) {
      prevSession = JSON.parse(fs.readFileSync(prevSessPath, 'utf8'));
    }
    const priorByScreen = {};
    for (const s of fb.screens || []) {
      const items = [];
      for (const a of s.annotations || []) {
        items.push({
          id: a.id || `${s.id}-n${a.n}`,
          text: a.comment || (Array.isArray(a.tags) ? a.tags.join(', ') : 'Fix issue'),
          target: a.target || null,
          tags: a.tags || []
        });
      }
      if (Array.isArray(s.roundCheck) && prevSession) {
        const prevScreen = (prevSession.screens || []).find((x) => x.id === s.id);
        const prevHist = (prevScreen && (prevScreen.roundHistory || prevScreen.round1History)) || [];
        for (const rc of s.roundCheck) {
          if (rc.status === 'still_bug') {
            const orig = prevHist.find((h) => h.id === rc.id);
            if (orig) items.push({ id: orig.id, text: orig.text, stillBroken: true });
          }
        }
      }
      if (items.length > 0) priorByScreen[s.id] = items;
    }
    return priorByScreen;
  } catch {
    return {};
  }
}

const args = parseArgs(process.argv);
const projectDir = path.resolve(args.project || process.cwd());
const title = args.title || path.basename(projectDir);
const rootDir = path.join(projectDir, '.design-review');
fs.mkdirSync(rootDir, { recursive: true });
const gitExcluded = ensureGitExclude(projectDir);

let maxRound = 0;
for (const entry of fs.readdirSync(rootDir)) {
  const m = /^round-(\d+)$/.exec(entry);
  if (m && fs.statSync(path.join(rootDir, entry)).isDirectory()) {
    maxRound = Math.max(maxRound, Number(m[1]));
  }
}

const round = maxRound + 1;
const roundDir = path.join(rootDir, `round-${round}`);
const screensDir = path.join(roundDir, 'screens');
const beforeDir = path.join(roundDir, 'before');
const annotatedDir = path.join(roundDir, 'annotated');
const refsDir = path.join(roundDir, 'refs');
for (const d of [screensDir, beforeDir, annotatedDir, refsDir]) {
  fs.mkdirSync(d, { recursive: true });
}

let beforeCount = 0;
let priorIssues = {};
if (maxRound >= 1) {
  const prevDir = path.join(rootDir, `round-${maxRound}`);
  beforeCount = copyDirFiles(path.join(prevDir, 'screens'), beforeDir);
  priorIssues = extractPriorIssues(prevDir);
}

const priorIssuesCount = Object.values(priorIssues).reduce((acc, arr) => acc + arr.length, 0);
const priorIssuesPath = path.join(roundDir, 'prior-issues.json');
if (priorIssuesCount > 0) {
  fs.writeFileSync(priorIssuesPath, JSON.stringify(priorIssues, null, 2), 'utf8');
}

const sessionPath = path.join(roundDir, 'session.json');
if (!fs.existsSync(sessionPath)) {
  fs.writeFileSync(sessionPath, JSON.stringify({ title, round, screens: [] }, null, 2), 'utf8');
}

console.log(JSON.stringify({
  ok: true,
  projectDir,
  round,
  roundDir,
  sessionPath,
  screensDir,
  beforeDir,
  beforeCount,
  priorIssuesPath: priorIssuesCount > 0 ? priorIssuesPath : null,
  priorIssuesCount,
  gitExcluded
}, null, 2));
