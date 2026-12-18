'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROOT, manifest } = require('./helpers');
const { walk, readJson } = require('../src/util');
const { compose } = require('../src/settings');
const { ALL } = require('../src/steps');

const FILES = path.join(ROOT, 'files');

test('every shipped file is tagged in the manifest (drift guard)', () => {
  const untagged = walk(FILES).filter((f) => !(f in manifest.files));
  assert.deepEqual(untagged, [], `untagged files: ${untagged.join(', ')}`);
});

test('every manifest file exists in the package', () => {
  const missing = Object.keys(manifest.files).filter((f) => !fs.existsSync(path.join(FILES, f)));
  assert.deepEqual(missing, []);
});

test('every entry of the shipped settings.json is covered by a manifest rule', () => {
  const shipped = readJson(path.join(FILES, 'settings.json'));
  const { unmatched } = compose(shipped, manifest, ['mobile', 'rn', 'ios', 'android', 'video', 'trading', 'bypass'], 'macos');
  assert.deepEqual(unmatched, []);
});

test('manifest MCP servers are exactly the seven user level servers', () => {
  assert.deepEqual(
    Object.keys(manifest.mcp).sort(),
    ['XcodeBuildMCP', 'alpaca', 'android', 'claude-video-vision', 'context7', 'maverick', 'transcript-search'],
  );
});

test('every manifest MCP is registered by exactly one step, and vice versa', () => {
  const fromSteps = ALL.filter((s) => s.mcp).map((s) => s.mcp).sort();
  assert.deepEqual(fromSteps, Object.keys(manifest.mcp).sort());
});

test('step ids are unique and every requires points at a real step', () => {
  const ids = ALL.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const s of ALL) for (const r of s.requires || []) assert.ok(ids.includes(r), `${s.id} requires unknown ${r}`);
});

test('maintainer only and machine specific files are not in the package folder at all', () => {
  for (const rel of ['commands/updateClaudeNpm.md', 'settings.local.json']) {
    assert.ok(!fs.existsSync(path.join(FILES, rel)), `${rel} must not be in files/`);
    assert.ok(!(rel in manifest.files), `${rel} must not be listed in the manifest`);
  }
});

test('no email address, home path or employer marker in anything shipped', () => {
  // The markers are built from parts so this file does not spell them out itself.
  const markers = [['H', 'L', ' is UK'].join(''), ['x', 'hl', 'access'].join('-'), ['x', 'hl', 'client'].join('-'), '/Users/'];
  const email = /[A-Za-z0-9._%+-]+@(?!example\.com)[A-Za-z0-9-]+\.[A-Za-z]{2,}/; // example.com placeholders are fine
  const hits = [];
  const check = (rel, text) => {
    if (email.test(text)) hits.push(`${rel}: an email address`);
    for (const p of markers) if (text.includes(p)) hits.push(`${rel}: ${p.slice(0, 4)}...`);
  };
  for (const dir of [FILES, path.join(ROOT, 'src')]) {
    for (const f of walk(dir)) check(f, fs.readFileSync(path.join(dir, f), 'utf8'));
  }
  for (const f of ['package.json', 'manifest.json', 'README.md', 'LICENSE']) check(f, fs.readFileSync(path.join(ROOT, f), 'utf8'));
  assert.deepEqual(hits, []);
});
