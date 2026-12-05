#!/usr/bin/env node
/**
 * Zero-dependency web screenshot + DOM element map capture via Chrome DevTools Protocol.
 */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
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

function findChrome(override) {
  if (override) return override;
  const candidates = [
    'google-chrome',
    'chromium',
    'chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ];
  for (const c of candidates) {
    if (c.startsWith('/')) {
      if (fs.existsSync(c)) return c;
    } else {
      try {
        const resolved = execFileSync('which', [c], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
        if (resolved) return resolved;
      } catch {}
    }
  }
  throw new Error('Chrome/Chromium binary not found. Pass --chrome <path>.');
}

function launchChrome(bin, userDataDir, width, height) {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--hide-scrollbars',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      `--window-size=${width},${height}`,
      'about:blank'
    ], { stdio: ['ignore', 'ignore', 'pipe'] });

    let stderr = '';
    const timer = setTimeout(() => {
      proc.kill();
      reject(new Error('Timed out waiting for Chrome DevTools endpoint'));
    }, 15000);

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
      const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(stderr);
      if (m) {
        clearTimeout(timer);
        resolve({ proc, browserWsUrl: m[1] });
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early with code ${code}: ${stderr.slice(0, 300)}`));
    });
  });
}

function createCdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();
    const listeners = new Map();

    ws.onopen = () => resolve({
      send(method, params = {}) {
        return new Promise((res, rej) => {
          const id = nextId++;
          pending.set(id, { res, rej });
          ws.send(JSON.stringify({ id, method, params }));
        });
      },
      once(eventName, timeoutMs = 15000) {
        return new Promise((res, rej) => {
          const t = setTimeout(() => rej(new Error(`Timed out waiting for ${eventName}`)), timeoutMs);
          listeners.set(eventName, (params) => { clearTimeout(t); res(params); });
        });
      },
      close() { try { ws.close(); } catch {} }
    });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      } else if (msg.method && listeners.has(msg.method)) {
        const fn = listeners.get(msg.method);
        listeners.delete(msg.method);
        fn(msg.params);
      }
    };
    ws.onerror = reject;
  });
}

const DOM_MAP_EXPR = `(() => {
  const vw = window.innerWidth || 1;
  const vh = window.innerHeight || 1;
  const sel = 'button,a,input,select,textarea,[role="button"],[data-testid],header,nav,main,section,form,h1,h2,img';
  const nodes = Array.from(document.querySelectorAll(sel));
  const out = [];
  const seen = new Set();
  for (const el of nodes) {
    if (out.length >= 80) break;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) continue;
    if (r.bottom < 0 || r.right < 0 || r.top > vh || r.left > vw) continue;
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') continue;
    let id = el.tagName.toLowerCase();
    if (el.id) id += '#' + el.id;
    else if (el.getAttribute('data-testid')) id += '[data-testid="' + el.getAttribute('data-testid') + '"]';
    else if (typeof el.className === 'string' && el.className.trim()) {
      const cls = el.className.trim().split(/\\s+/).slice(0, 2).join('.');
      if (cls) id += '.' + cls;
    }
    const key = id + ':' + Math.round(r.left) + ',' + Math.round(r.top);
    if (seen.has(key)) continue;
    seen.add(key);
    const rawLabel = el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.getAttribute('alt') || id;
    const label = rawLabel.replace(/\\s+/g, ' ').trim().slice(0, 48);
    out.push({
      selector: id,
      label,
      x: Math.round((Math.max(0, r.left) / vw) * 1000) / 10,
      y: Math.round((Math.max(0, r.top) / vh) * 1000) / 10,
      w: Math.round((Math.min(vw, r.width) / vw) * 1000) / 10,
      h: Math.round((Math.min(vh, r.height) / vh) * 1000) / 10
    });
  }
  return out;
})()`;

const args = parseArgs(process.argv);
if (!args.url || !args.out) {
  console.error('Usage: capture-web.mjs --url <url> --out <png-path> [--width 1440] [--height 900] [--full-page] [--wait 800] [--elements-out <json-path>]');
  process.exit(1);
}

const width = Number(args.width || 1440);
const height = Number(args.height || 900);
const waitMs = Number(args.wait || 800);
const timeoutSec = Number(args.timeout || 30);
const fullPage = Boolean(args['full-page']);
const outPath = path.resolve(args.out);
const elementsOut = args['elements-out'] ? path.resolve(args['elements-out']) : null;
fs.mkdirSync(path.dirname(outPath), { recursive: true });
if (elementsOut) fs.mkdirSync(path.dirname(elementsOut), { recursive: true });

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dr-chrome-'));
const chromeBin = findChrome(args.chrome);
let proc = null;

const watchdog = timeoutSec > 0 ? setTimeout(() => {
  console.error(`capture-web timed out after ${timeoutSec}s for ${args.url}`);
  if (proc) { try { proc.kill('SIGKILL'); } catch {} }
  fs.rmSync(tmpDir, { recursive: true, force: true });
  process.exit(2);
}, timeoutSec * 1000) : null;
if (watchdog) watchdog.unref();

try {
  const launched = await launchChrome(chromeBin, tmpDir, width, height);
  proc = launched.proc;

  // Query page target from HTTP /json/list on the same ephemeral port
  const u = new URL(launched.browserWsUrl);
  const res = await fetch(`http://127.0.0.1:${u.port}/json/list`);
  const list = await res.json();
  const page = list.find((t) => t.type === 'page') || list[0];
  if (!page) throw new Error('No Chrome page target found');

  const cdp = await createCdp(page.webSocketDebuggerUrl);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: width <= 500
  });

  const loadPromise = cdp.once('Page.loadEventFired', 20000).catch(() => {});
  await cdp.send('Page.navigate', { url: args.url });
  await loadPromise;
  await new Promise((r) => setTimeout(r, waitMs));

  let captureHeight = height;
  const screenshotParams = { format: 'png' };
  if (fullPage) {
    const metrics = await cdp.send('Page.getLayoutMetrics');
    const contentH = Math.min(8000, Math.ceil((metrics.cssContentSize || metrics.contentSize).height || height));
    captureHeight = Math.max(height, contentH);
    screenshotParams.clip = { x: 0, y: 0, width, height: captureHeight, scale: 1 };
    screenshotParams.captureBeyondViewport = true;
  }

  const shot = await cdp.send('Page.captureScreenshot', screenshotParams);
  fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));

  let elementsCount = 0;
  if (elementsOut) {
    const ev = await cdp.send('Runtime.evaluate', { expression: DOM_MAP_EXPR, returnByValue: true });
    const elements = (ev.result && ev.result.value) || [];
    elementsCount = elements.length;
    fs.writeFileSync(elementsOut, JSON.stringify(elements, null, 2), 'utf8');
  }

  cdp.close();
  console.log(JSON.stringify({ ok: true, out: outPath, width, height: captureHeight, elementsOut, elementsCount }, null, 2));
} finally {
  if (watchdog) clearTimeout(watchdog);
  if (proc) { try { proc.kill('SIGKILL'); } catch {} }
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
