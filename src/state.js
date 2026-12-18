'use strict';

const path = require('path');
const { readJson, writeJson } = require('./util');

const FILE = '.claude-code-setup.json';

function statePath(claudeDir) { return path.join(claudeDir, FILE); }

function loadState(claudeDir) {
  return readJson(statePath(claudeDir), null);
}

// Only non secret facts are ever stored: version, OS, the chosen profiles and
// per step status. API keys go to the `claude` CLI and nowhere else.
function saveState(claudeDir, { version, os, profiles, extras, steps, alpacaLive = false }) {
  writeJson(statePath(claudeDir), {
    version,
    updatedAt: new Date().toISOString(),
    os,
    profiles: [...profiles].filter((p) => p !== 'base'),
    extras: [...extras],
    alpacaLive: Boolean(alpacaLive),
    steps,
  });
}

module.exports = { loadState, saveState };
