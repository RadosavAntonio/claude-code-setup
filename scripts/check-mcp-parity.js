#!/usr/bin/env node
'use strict';

// Maintainer check: does this package install every MCP server that is
// registered on the maintainer's own machine? Reads server NAMES from
// ~/.claude.json and compares them with manifest.json. It never reads or
// prints any value (no commands, no env, no keys).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readJson } = require('../src/util');

const manifest = readJson(path.join(__dirname, '..', 'manifest.json'));
const file = process.env.CLAUDE_JSON || path.join(os.homedir(), '.claude.json');
if (!fs.existsSync(file)) { console.log('no ~/.claude.json here, nothing to compare'); process.exit(0); }

const local = Object.keys((readJson(file, {}) || {}).mcpServers || {}).sort();
const shipped = Object.keys(manifest.mcp).sort();
const missing = local.filter((n) => !shipped.includes(n));
const extra = shipped.filter((n) => !local.includes(n));

console.log(`local MCP servers:   ${local.join(', ') || '(none)'}`);
console.log(`package installs:    ${shipped.join(', ')}`);
if (missing.length) {
  console.error(`NOT covered by the package: ${missing.join(', ')}`);
  process.exit(1);
}
if (extra.length) console.log(`package-only (not registered locally): ${extra.join(', ')}`);
console.log('parity ok: every local MCP server is installed by the package');
