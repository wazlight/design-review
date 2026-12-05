#!/usr/bin/env node
/**
 * Capture mobile/Flutter screenshots from Android (adb), iOS Simulator (xcrun simctl),
 * or existing PNG files (e.g. Flutter golden captures) with optional UI element map.
 */
import { execFileSync } from 'node:child_process';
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

function readPngSize(buf) {
  if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') {
    return { width: 390, height: 844 };
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20)
  };
}

function parseUiAutomatorXml(xml, screenW, screenH) {
  const elements = [];
  const seen = new Set();
  const nodeRegex = /<node\s+([^>]+?)\/?>/g;
  const attr = (str, name) => {
    const m = new RegExp(`${name}="([^"]*)"`).exec(str);
    return m ? m[1] : '';
  };

  let match;
  while ((match = nodeRegex.exec(xml)) !== null && elements.length < 80) {
    const attrs = match[1];
    const bounds = attr(attrs, 'bounds');
    const bm = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(bounds);
    if (!bm) continue;
    const x1 = Number(bm[1]), y1 = Number(bm[2]), x2 = Number(bm[3]), y2 = Number(bm[4]);
    const w = x2 - x1, h = y2 - y1;
    if (w < 12 || h < 12 || w >= screenW * 0.98 && h >= screenH * 0.98) continue;

    const resId = attr(attrs, 'resource-id').split('/').pop();
    const text = attr(attrs, 'text');
    const desc = attr(attrs, 'content-desc');
    const cls = attr(attrs, 'class').split('.').pop();
    const clickable = attr(attrs, 'clickable') === 'true';
    if (!resId && !text && !desc && !clickable) continue;

    const selector = resId ? `${cls || 'View'}#${resId}` : `${cls || 'Widget'}${text ? `("${text.slice(0, 24)}")` : ''}`;
    const key = `${selector}:${x1},${y1}`;
    if (seen.has(key)) continue;
    seen.add(key);

    elements.push({
      selector,
      label: (desc || text || resId || cls || 'Widget').slice(0, 48),
      x: Math.round((x1 / screenW) * 1000) / 10,
      y: Math.round((y1 / screenH) * 1000) / 10,
      w: Math.round((w / screenW) * 1000) / 10,
      h: Math.round((h / screenH) * 1000) / 10
    });
  }
  return elements;
}

const args = parseArgs(process.argv);
const mode = args.mode || (args.src ? 'file' : 'adb');
if (!args.out) {
  console.error('Usage: capture-mobile.mjs --mode <adb|ios|file> --out <png-path> [--device <id>] [--src <path>] [--elements-out <json-path>]');
  process.exit(1);
}

const outPath = path.resolve(args.out);
const elementsOut = args['elements-out'] ? path.resolve(args['elements-out']) : null;
fs.mkdirSync(path.dirname(outPath), { recursive: true });
if (elementsOut) fs.mkdirSync(path.dirname(elementsOut), { recursive: true });

if (mode === 'adb') {
  const baseArgs = args.device ? ['-s', args.device] : [];
  const pngBuf = execFileSync('adb', [...baseArgs, 'exec-out', 'screencap', '-p'], { maxBuffer: 50 * 1024 * 1024 });
  fs.writeFileSync(outPath, pngBuf);
  const { width, height } = readPngSize(pngBuf);

  let elementsCount = 0;
  if (elementsOut) {
    let elements = [];
    try {
      execFileSync('adb', [...baseArgs, 'shell', 'uiautomator', 'dump', '/sdcard/dr_ui.xml'], { stdio: 'ignore' });
      const xml = execFileSync('adb', [...baseArgs, 'exec-out', 'cat', '/sdcard/dr_ui.xml'], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
      elements = parseUiAutomatorXml(xml, width, height);
    } catch {}
    elementsCount = elements.length;
    fs.writeFileSync(elementsOut, JSON.stringify(elements, null, 2), 'utf8');
  }

  console.log(JSON.stringify({ ok: true, mode, out: outPath, width, height, elementsOut, elementsCount }, null, 2));
} else if (mode === 'ios') {
  const device = args.device || 'booted';
  execFileSync('xcrun', ['simctl', 'io', device, 'screenshot', outPath], { stdio: 'inherit' });
  const buf = fs.readFileSync(outPath);
  const { width, height } = readPngSize(buf);
  if (elementsOut) fs.writeFileSync(elementsOut, '[]', 'utf8');
  console.log(JSON.stringify({ ok: true, mode, out: outPath, width, height, elementsOut, elementsCount: 0 }, null, 2));
} else if (mode === 'file') {
  if (!args.src) {
    console.error('--src <path> is required when --mode file');
    process.exit(1);
  }
  const srcPath = path.resolve(args.src);
  fs.copyFileSync(srcPath, outPath);
  const buf = fs.readFileSync(outPath);
  const { width, height } = readPngSize(buf);
  if (elementsOut && !fs.existsSync(elementsOut)) fs.writeFileSync(elementsOut, '[]', 'utf8');
  console.log(JSON.stringify({ ok: true, mode, out: outPath, width, height, elementsOut, elementsCount: 0 }, null, 2));
} else {
  console.error(`Unsupported mode: ${mode}`);
  process.exit(1);
}
