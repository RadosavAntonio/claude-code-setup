#!/usr/bin/env node
'use strict';

// Fails when the shipped config and manifest.json have drifted apart. Run after
// scripts/sync-from-local.sh and before publishing (npm run check:manifest).
const path = require('path');
const { walk, readJson } = require('../src/util');
const { compose } = require('../src/settings');
const { ALL } = require('../src/steps');

const root = path.join(__dirname, '..');
const manifest = readJson(path.join(root, 'manifest.json'));
const filesDir = path.join(root, 'files');
const problems = [];

for (const f of walk(filesDir)) {
  if (!(f in manifest.files)) problems.push(`files/${f} has no entry in manifest.json (tag it with profiles, or mark it skip)`);
}
for (const f of Object.keys(manifest.files)) {
  if (!walk(filesDir).includes(f)) problems.push(`manifest.json lists ${f} but files/${f} does not exist`);
}

const shipped = readJson(path.join(filesDir, 'settings.json'), {});
const { unmatched } = compose(shipped, manifest, ['mobile', 'rn', 'ios', 'android', 'video', 'trading', 'bypass'], 'macos');
for (const u of unmatched) problems.push(`settings.json entry has no manifest rule: ${u}`);

const fromSteps = ALL.filter((s) => s.mcp).map((s) => s.mcp).sort().join(',');
const fromManifest = Object.keys(manifest.mcp).sort().join(',');
if (fromSteps !== fromManifest) problems.push(`MCP servers differ. steps: ${fromSteps} manifest: ${fromManifest}`);

if (problems.length) {
  console.error(`manifest check failed (${problems.length}):`);
  problems.forEach((p) => console.error(`  - ${p}`));
  process.exit(1);
}
console.log(`manifest ok: ${Object.keys(manifest.files).length} files, ${Object.keys(manifest.mcp).length} MCP servers`);
