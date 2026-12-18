'use strict';

const fs = require('fs');
const path = require('path');

const useColor = () => !process.env.NO_COLOR && process.env.TERM !== 'dumb';
const wrap = (code) => (s) => (useColor() ? `\x1b[${code}m${s}\x1b[0m` : String(s));

const c = {
  green: wrap(32),
  yellow: wrap(33),
  red: wrap(31),
  cyan: wrap(36),
  bold: wrap(1),
  dim: wrap(2),
};

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readText(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch (_) { return null; }
}

function readJson(file, fallback = null) {
  const t = readText(file);
  if (t === null) return fallback;
  try { return JSON.parse(t); } catch (_) { return fallback; }
}

function writeJson(file, value) {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

function sameContent(a, b) {
  try { return fs.readFileSync(a).equals(fs.readFileSync(b)); } catch (_) { return false; }
}

function timestamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

// Copy `file` to a backup next to it and return the backup path. Uses
// <file>.bak when free, else a timestamped name so an earlier backup is never
// overwritten.
function backup(file) {
  if (!fs.existsSync(file)) return null;
  let dest = `${file}.bak`;
  if (fs.existsSync(dest)) dest = `${file}.bak-${timestamp()}`;
  fs.copyFileSync(file, dest);
  return dest;
}

function walk(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, base));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out.sort();
}

// Single quote a value for a POSIX shell.
function shq(s) {
  return `'${String(s).replace(/'/g, `'\\''`)}'`;
}

module.exports = { c, ensureDir, readText, readJson, writeJson, sameContent, backup, walk, shq };
