'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { Readable, Writable } = require('stream');
const { UI } = require('../src/ui');
const { createFake } = require('../src/exec');
const { buildCtx } = require('../src/ctx');
const { readJson } = require('../src/util');

const ROOT = path.join(__dirname, '..');
const manifest = readJson(path.join(ROOT, 'manifest.json'));

function tmpHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'ccs-test-'));
}

function sink() {
  const chunks = [];
  const stream = new Writable({ write(chunk, _e, cb) { chunks.push(chunk.toString()); cb(); } });
  stream.text = () => chunks.join('').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
  return stream;
}

// A UI that answers from a list of lines, then falls back to defaults.
function scriptedUi(lines = []) {
  const output = sink();
  const ui = new UI({ input: Readable.from(lines.map((l) => `${l}\n`)), output });
  ui.text = () => output.text();
  return ui;
}

const MAC = { os: 'macos', arch: 'arm64', wsl: false, shell: 'zsh' };

// Build a ctx on a temp home with a fake runner. `handler` decides what each
// probe or run returns, so a test can say "nothing is installed".
function makeCtx({ profiles = [], extras = [], flags = {}, answers = {}, handler, lines = [], envInfo = {}, home } = {}) {
  const h = home || tmpHome();
  const runner = createFake(handler || (() => ({})));
  const ui = scriptedUi(lines);
  const info = { ...MAC, ...envInfo, rcFile: path.join(h, '.zshrc') };
  const ctx = buildCtx({
    home: h, claudeDir: path.join(h, '.claude'), filesDir: path.join(ROOT, 'files'),
    manifest, runner, ui, envInfo: info, profiles, extras, flags, version: '0.0.0-test', answers,
  });
  return { ctx, runner, ui, home: h };
}

// Everything reports "not installed, nothing logged in".
const NOTHING = (kind, cmd, args) => {
  if (kind === 'have') return { status: 1 };
  if (cmd === 'claude' && args[0] === 'mcp' && args[1] === 'get') return { status: 1, stderr: 'No MCP server named "x". Configured servers: none' };
  if (cmd === 'claude' && args[0] === 'auth') return { status: 1 };
  if (cmd === 'claude' && args[0] === 'plugin') return { status: 0, stdout: '[]' };
  if (cmd === 'gh') return { status: 1 };
  if (cmd === 'brew') return { status: 1 };
  if (cmd === 'xcodebuild' || cmd === 'xcrun' || cmd === 'xcode-select') return { status: 1 };
  return { status: 0 };
};

// A pretend machine that remembers what was installed. Homebrew, git and python
// exist; nothing else does until `brew install` is run for it. Logins, plugins
// and MCP registrations are remembered too, so a full run can be checked end to end.
const BIN_OF = { 'whisper-cpp': 'whisper-cli', cocoapods: 'pod', typescript: 'tsc', 'claude-code': 'claude' };
function machine({ installed = [], brewInstallFails = false, loggedIn = false, mcp = [], xcode = false } = {}) {
  const have = new Set(['brew', 'git', 'python3', 'bash', ...installed]);
  const mcps = new Set(mcp);
  const plugins = new Set();
  const state = { claude: loggedIn, gh: false };
  const handler = (kind, cmd, args) => {
    if (kind === 'have') return { status: have.has(cmd) ? 0 : 1 };
    if (cmd === 'bash' && /command -v python3/.test(args[1] || '')) return { stdout: '/opt/homebrew/bin/python3' };
    if (cmd === 'xcode-select') return { status: 0, stdout: xcode ? '/Applications/Xcode.app/Contents/Developer' : '/Library/Developer/CommandLineTools' };
    if (cmd === 'xcodebuild') return { status: xcode ? 0 : 1 };
    if (cmd === 'xcrun') return args[0] === '--find' ? { status: xcode ? 0 : 1 } : { status: 0, stdout: xcode ? 'iOS 27.3 (27.3)' : '' };
    if (cmd === 'brew' && args[0] === 'install') {
      if (brewInstallFails) return { status: 1 };
      const f = args[args.length - 1];
      have.add(f); have.add(BIN_OF[f] || f);
      return { status: 0 };
    }
    if (cmd === 'brew' && args[0] === 'list') return { status: have.has(args[args.length - 1]) ? 0 : 1 };
    if (cmd === 'claude' && args[0] === 'auth' && args[1] === 'login') { state.claude = true; return { status: 0 }; }
    if (cmd === 'claude' && args[0] === 'auth') return state.claude ? { status: 0, stdout: '{"loggedIn":true}' } : { status: 1 };
    if (cmd === 'claude' && args[0] === 'mcp' && args[1] === 'get') return mcps.has(args[2]) ? { status: 0, stdout: 'Status: ✔ Connected' } : { status: 1, stderr: 'No MCP server named "' + args[2] + '". Configured servers: none' };
    if (cmd === 'claude' && args[0] === 'mcp' && args[1] === 'add-json') { mcps.add(args[2]); return { status: 0 }; }
    if (cmd === 'claude' && args[0] === 'plugin' && args[1] === 'install') { plugins.add(args[2]); return { status: 0 }; }
    if (cmd === 'claude' && args[0] === 'plugin' && args[1] === 'list') return { status: 0, stdout: JSON.stringify([...plugins].map((id) => ({ id }))) };
    if (cmd === 'claude' && args[0] === 'plugin') return { status: 0, stdout: 'claude-plugins-official' };
    if (cmd === 'gh' && args[0] === 'auth' && args[1] === 'login') { state.gh = true; return { status: 0 }; }
    if (cmd === 'gh') return { status: state.gh ? 0 : 1 };
    return { status: 0 };
  };
  handler.mcps = mcps;
  handler.plugins = plugins;
  return handler;
}

module.exports = { machine, ROOT, manifest, tmpHome, sink, scriptedUi, makeCtx, NOTHING, MAC };
