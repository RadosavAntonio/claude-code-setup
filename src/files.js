'use strict';

const fs = require('fs');
const path = require('path');
const { ensureDir, readText, readJson, sameContent, backup } = require('./util');
const { compose, merge } = require('./settings');
const { upsertBlock, coversLines, MD } = require('./block');

const included = (entry, selected, os) => {
  if (!entry || entry.skip) return false;
  if (entry.os && !entry.os.includes(os)) return false;
  const p = entry.profiles || [];
  return p.includes('base') || p.some((x) => selected.has(x));
};

// Install every shipped file the chosen profiles need. `mirror` replaces
// settings.json and CLAUDE.md wholesale (with a backup) instead of merging.
// `dryRun` reports what would change without writing.
function installFiles({ filesDir, claudeDir, manifest, profiles, os, mirror = false, dryRun = false, log = () => {} }) {
  const selected = new Set(profiles);
  const results = [];
  const note = (kind, rel, extra = '') => { results.push({ kind, rel, extra }); log(kind, rel, extra); };

  for (const [rel, entry] of Object.entries(manifest.files)) {
    if (!included(entry, selected, os)) continue;
    const src = path.join(filesDir, rel);
    const dest = path.join(claudeDir, rel);
    if (!fs.existsSync(src)) { note('missing', rel, 'not in package'); continue; }

    if (entry.mode === 'settings') { installSettings({ src, dest, manifest, selected, os, mirror, dryRun, note }); continue; }
    if (entry.mode === 'block') { installClaudeMd({ src, dest, mirror, dryRun, note }); continue; }

    if (fs.existsSync(dest) && sameContent(src, dest)) { note('unchanged', rel); continue; }
    const existed = fs.existsSync(dest);
    if (!dryRun) {
      ensureDir(path.dirname(dest));
      const bak = existed ? backup(dest) : null;
      fs.copyFileSync(src, dest);
      if (rel.endsWith('.sh')) fs.chmodSync(dest, 0o755);
      note(existed ? 'updated' : 'installed', rel, bak ? `backup ${path.basename(bak)}` : '');
    } else {
      note(existed ? 'would update' : 'would install', rel);
    }
  }
  return results;
}

function installSettings({ src, dest, manifest, selected, os, mirror, dryRun, note }) {
  const rel = 'settings.json';
  const shipped = readJson(src, {});
  const existingText = readText(dest);
  let next;
  let summary = '';
  const { fragment } = compose(shipped, manifest, [...selected], os);
  if (mirror) {
    // Mirror replaces the file, but still only with what the chosen profiles
    // need: personal keys and the bypass opt in never leak in.
    next = fragment;
    summary = 'mirrored';
  } else {
    const existing = existingText === null ? {} : readJson(dest, null);
    if (existing === null) { note('skipped', rel, 'existing file is not valid JSON, left untouched'); return; }
    const { merged, added } = merge(existing, fragment);
    next = merged;
    summary = added.length ? `added ${added.length} entries` : '';
  }
  const nextText = `${JSON.stringify(next, null, 2)}\n`;
  if (existingText === nextText) { note('unchanged', rel); return; }
  if (dryRun) { note(existingText === null ? 'would install' : 'would update', rel, summary); return; }
  ensureDir(path.dirname(dest));
  const bak = existingText === null ? null : backup(dest);
  fs.writeFileSync(dest, nextText);
  note(existingText === null ? 'installed' : 'updated', rel, [summary, bak ? `backup ${path.basename(bak)}` : ''].filter(Boolean).join(', '));
}

function installClaudeMd({ src, dest, mirror, dryRun, note }) {
  const rel = 'CLAUDE.md';
  const shipped = readText(src);
  const existing = readText(dest);
  // If the user's own file already holds the rules (nearly line for line, as on
  // the machine the setup came from), adding our block would only duplicate them.
  if (!mirror && existing && !existing.includes(MD.start) && coversLines(existing, shipped, { threshold: 0.9 })) {
    note('unchanged', rel, 'your CLAUDE.md already has these rules');
    return;
  }
  // Always inside the managed block, so a later normal run replaces it
  // instead of appending a second copy. Mirror drops the user's own text.
  const next = upsertBlock(mirror ? '' : existing, shipped, MD);
  if (existing === next) { note('unchanged', rel); return; }
  if (dryRun) { note(existing === null ? 'would install' : 'would update', rel); return; }
  ensureDir(path.dirname(dest));
  const bak = existing === null ? null : backup(dest);
  fs.writeFileSync(dest, next);
  note(existing === null ? 'installed' : 'updated', rel, bak ? `backup ${path.basename(bak)}` : 'managed block');
}

module.exports = { installFiles, included };
