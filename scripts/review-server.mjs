#!/usr/bin/env node
/**
 * Local zero-dependency review server: serves the Quiet review UI,
 * also writes a standalone offline review.html, and waits for POST /api/submit.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_PATH = path.resolve(__dirname, '../resources/review-ui.html');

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

function mimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.json') return 'application/json; charset=utf-8';
  if (ext === '.html') return 'text/html; charset=utf-8';
  return 'application/octet-stream';
}

function safeJsonForHtml(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

function readDataUrl(dataUrl) {
  const m = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || '');
  if (!m) return null;
  const mime = m[1].toLowerCase();
  const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg'
    : mime.includes('webp') ? 'webp'
    : mime.includes('svg') ? 'svg'
    : 'png';
  return { ext, buf: Buffer.from(m[2], 'base64') };
}

function openBrowser(url) {
  const cmd = process.platform === 'darwin' ? 'open' : 'xdg-open';
  try {
    const child = spawn(cmd, [url], { detached: true, stdio: 'ignore' });
    child.unref();
  } catch {}
}

function prepareSession(rawSession, roundDir, mode) {
  const copy = JSON.parse(JSON.stringify(rawSession));
  const mapAsset = (relOrUrl) => {
    if (!relOrUrl) return null;
    if (/^(https?:|data:)/i.test(relOrUrl)) return relOrUrl;
    const clean = relOrUrl.replace(/^\.\//, '').replace(/^\/+/, '');
    return mode === 'http' ? `/files/${clean}` : `./${clean}`;
  };
  copy.screens = (copy.screens || []).map((s) => {
    const out = { ...s };
    if (out.image) out.image = mapAsset(out.image);
    if (out.beforeImage) out.beforeImage = mapAsset(out.beforeImage);
    if (out.elementsFile && (!out.elements || !out.elements.length)) {
      const elPath = path.resolve(roundDir, out.elementsFile);
      if (elPath.startsWith(roundDir + path.sep) && fs.existsSync(elPath)) {
        try { out.elements = JSON.parse(fs.readFileSync(elPath, 'utf8')); } catch {}
      }
    }
    delete out.elementsFile;
    return out;
  });
  return copy;
}

const args = parseArgs(process.argv);
if (!args.session) {
  console.error('Usage: review-server.mjs --session <path/to/session.json> [--port 0] [--no-open] [--timeout 1800]');
  process.exit(1);
}

const sessionPath = path.resolve(args.session);
const roundDir = path.dirname(sessionPath);
const rawSession = JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
const templateHtml = fs.readFileSync(TEMPLATE_PATH, 'utf8');

// Write offline-ready review.html inside roundDir
const offlineSession = prepareSession(rawSession, roundDir, 'file');
const offlineHtml = templateHtml.replace('/*__SESSION_DATA__*/ null', safeJsonForHtml(offlineSession));
const offlineHtmlPath = path.join(roundDir, 'review.html');
fs.writeFileSync(offlineHtmlPath, offlineHtml, 'utf8');

const httpSession = prepareSession(rawSession, roundDir, 'http');
const httpHtml = templateHtml.replace('/*__SESSION_DATA__*/ null', safeJsonForHtml(httpSession));

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (req.method === 'GET' && urlPath === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && (urlPath === '/' || urlPath === '/index.html')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(httpHtml);
    return;
  }

  if (req.method === 'GET' && urlPath.startsWith('/files/')) {
    const rel = decodeURIComponent(urlPath.slice('/files/'.length));
    const target = path.resolve(roundDir, rel);
    if (!target.startsWith(roundDir + path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': mimeType(target), 'Cache-Control': 'no-store' });
    fs.createReadStream(target).pipe(res);
    return;
  }

  if (req.method === 'POST' && urlPath === '/api/submit') {
    const chunks = [];
    let total = 0;
    const MAX_BYTES = 50 * 1024 * 1024;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BYTES) { req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const feedback = body.feedback || {};
        const composites = body.composites || {};
        const references = body.references || {};

        const annotatedDir = path.join(roundDir, 'annotated');
        const refsDir = path.join(roundDir, 'refs');
        fs.mkdirSync(annotatedDir, { recursive: true });
        fs.mkdirSync(refsDir, { recursive: true });

        for (const [screenId, dataUrl] of Object.entries(composites)) {
          const parsed = readDataUrl(dataUrl);
          if (!parsed) continue;
          const safeId = screenId.replace(/[^a-zA-Z0-9._-]/g, '_');
          fs.writeFileSync(path.join(annotatedDir, `${safeId}-annotated.png`), parsed.buf);
        }

        const savedRefs = {};
        for (const [annId, dataUrl] of Object.entries(references)) {
          const parsed = readDataUrl(dataUrl);
          if (!parsed) continue;
          const safeId = annId.replace(/[^a-zA-Z0-9._-]/g, '_');
          const relRef = `refs/${safeId}.${parsed.ext}`;
          fs.writeFileSync(path.join(roundDir, relRef), parsed.buf);
          savedRefs[annId] = relRef;
        }

        for (const s of feedback.screens || []) {
          for (const a of s.annotations || []) {
            if (a.id && savedRefs[a.id]) {
              a.refImage = savedRefs[a.id];
              delete a.hasRefImage;
            }
          }
        }

        const feedbackPath = path.join(roundDir, 'feedback.json');
        fs.writeFileSync(feedbackPath, JSON.stringify(feedback, null, 2), 'utf8');

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, feedbackPath }));

        console.log(JSON.stringify({
          ok: true,
          feedbackPath,
          overallStatus: feedback.overallStatus,
          screensReviewed: (feedback.screens || []).length
        }));

        setTimeout(() => {
          server.close(() => process.exit(0));
        }, 300);
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

const port = Number(args.port || 0);
const timeoutSec = Number(args.timeout || 1800);

server.listen(port, '127.0.0.1', () => {
  const addr = server.address();
  const reviewUrl = `http://127.0.0.1:${addr.port}`;
  console.log(`REVIEW_URL=${reviewUrl}`);
  console.log(`OFFLINE_HTML=${offlineHtmlPath}`);
  if (!args['no-open']) openBrowser(reviewUrl);
});

if (timeoutSec > 0) {
  const timer = setTimeout(() => {
    console.error('Review server timed out waiting for submission.');
    server.close(() => process.exit(2));
  }, timeoutSec * 1000);
  timer.unref();
}
