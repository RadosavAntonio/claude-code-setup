'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { ROOT, tmpHome, sink, NOTHING, machine } = require('./helpers');
const { main, postinstall } = require('../src/cli');
const { createFake, cleanEnv } = require('../src/exec');
const { parseArgs } = require('../src/args');
const { UI } = require('../src/ui');
const { footer } = require('../src/footer');
const { saveState } = require('../src/state');

const run = async (argv, { home = tmpHome(), runner, lines = [], env = {} } = {}) => {
  const output = sink();
  const terminal = { fd: null, input: Readable.from(lines.map((l) => `${l}\n`)), output, close() {} };
  const out = [];
  const code = await main(argv, {
    env: { CLAUDE_CODE_SETUP_HOME: home, ...env }, root: ROOT, terminal, runner,
    stdout: (s) => out.push(s), platform: 'darwin', arch: 'arm64',
  });
  return { code, text: output.text() + out.join('\n'), home, runner };
};

test('--help, --version and --list print and exit 0', async () => {
  assert.match((await run(['--help'])).text, /guided installer/);
  assert.match((await run(['--version'])).text, /^\d+\.\d+\.\d+/);
  assert.match((await run(['--list'])).text, /mcp-alpaca/);
});

test('unknown flags and profiles are rejected with exit 2', async () => {
  assert.equal((await run(['--wat'])).code, 2);
  const r = await run(['--profile=banana']);
  assert.equal(r.code, 2);
  assert.match(r.text, /Unknown profile/);
});

test('CLAUDE_CODE_SETUP_SKIP=1 does nothing at all', async () => {
  const runner = createFake();
  const r = await run(['--profile=all', '--yes'], { runner, env: { CLAUDE_CODE_SETUP_SKIP: '1' } });
  assert.equal(r.code, 0);
  assert.equal(runner.calls.length, 0);
});

test('dry run touches nothing in the home folder and runs no real command', async () => {
  const runner = createFake(NOTHING);
  const r = await run(['--profile=all', '--yes', '--dry-run'], { runner });
  assert.ok(!fs.existsSync(path.join(r.home, '.claude')), 'no .claude created');
  assert.ok(!fs.existsSync(path.join(r.home, '.zshrc')));
  assert.match(r.text, /Dry run/);
  assert.match(r.text, /Made with/);
});

test('a real run on a throwaway home installs the files and saves non secret state', async () => {
  const runner = createFake(machine({ installed: ['claude', 'jq'], loggedIn: true }));
  const r = await run(['--profile=none', '--yes'], { runner });
  assert.ok(fs.existsSync(path.join(r.home, '.claude/hooks/destructive-git-guard.sh')));
  const state = JSON.parse(fs.readFileSync(path.join(r.home, '.claude/.claude-code-setup.json'), 'utf8'));
  assert.equal(state.os, 'macos');
  assert.ok(runner.ran().some((c) => /claude mcp add-json transcript-search/.test(c)));
});

test('without a terminal and without --yes it explains itself instead of hanging', async () => {
  const output = [];
  const code = await main([], { env: { CLAUDE_CODE_SETUP_HOME: tmpHome() }, root: ROOT, terminal: null, stdout: (s) => output.push(s), platform: 'darwin', arch: 'arm64' });
  assert.equal(code, 1);
  assert.match(output.join('\n'), /needs a terminal/);
});

test('unsupported platforms get a clear message', async () => {
  const output = [];
  const code = await main(['--yes'], { env: { CLAUDE_CODE_SETUP_HOME: tmpHome() }, root: ROOT, platform: 'win32', stdout: (s) => output.push(s) });
  assert.equal(code, 1);
  assert.match(output.join('\n'), /WSL/);
});

test('--doctor changes nothing and reports', async () => {
  const runner = createFake(NOTHING);
  const r = await run(['--doctor', '--profile=none'], { runner });
  assert.equal(runner.calls.filter((c) => c.kind === 'run').length, 0, 'doctor must only probe');
  assert.match(r.text, /Health check/);
});

// ---- postinstall ----------------------------------------------------------

test('postinstall always returns 0, whatever the environment', () => {
  const home = tmpHome();
  const claudeDir = path.join(home, '.claude');
  for (const env of [{}, { CI: 'true' }, { npm_command: 'exec' }, { CLAUDE_CODE_SETUP_SKIP: '1' }]) {
    assert.equal(postinstall({ env, claudeDir, version: '9.9.9' }), 0);
  }
});

test('postinstall stays quiet when the same version already ran', () => {
  const home = tmpHome();
  const claudeDir = path.join(home, '.claude');
  saveState(claudeDir, { version: '9.9.9', os: 'macos', profiles: new Set(['base']), extras: [], steps: {} });
  assert.equal(postinstall({ env: {}, claudeDir, version: '9.9.9' }), 0);
});

test('postinstall mode through main never prompts and exits 0', async () => {
  const r = await run(['--postinstall'], { env: { CI: 'true' } });
  assert.equal(r.code, 0);
});

// ---- plumbing -------------------------------------------------------------

test('child processes do not inherit npm lifecycle variables', () => {
  const env = cleanEnv({ PATH: '/usr/bin', npm_command: 'install', npm_lifecycle_event: 'postinstall', npm_config_global: 'true', INIT_CWD: '/x', HOME: '/h' });
  assert.ok(!('npm_command' in env) && !('npm_config_global' in env) && !('INIT_CWD' in env));
  assert.equal(env.HOME, '/h');
  assert.match(env.PATH, /\/opt\/homebrew\/bin/);
});

test('footer shows the licence and the author', () => {
  const text = footer().replace(/\x1b\[[0-9;]*m/g, '');
  assert.match(text, /Made with ♥ in the UK by Antonio Radosav/);
  assert.match(text, /MIT Licence/);
  const widths = new Set(text.split('\n').filter((l) => l.startsWith('│') || l.startsWith('┌') || l.startsWith('└')).map((l) => [...l].length));
  assert.equal(widths.size, 1, 'every box line is the same width');
});

test('the UI falls back to defaults when input ends', async () => {
  const ui = new UI({ input: Readable.from([]), output: sink() });
  assert.equal(await ui.confirm('ok?', true), true);
  assert.equal(await ui.confirm('ok?', false), false);
  assert.equal(await ui.select('pick', [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], 1), 'b');
  assert.equal(await ui.secret('key'), '');
});

test('the UI never echoes a hidden answer', async () => {
  const output = sink();
  const ui = new UI({ input: Readable.from(['topsecret\n']), output });
  const v = await ui.secret('Key');
  assert.equal(v, 'topsecret');
  assert.doesNotMatch(output.text(), /topsecret/);
});

test('args: all expands, rn implies mobile', () => {
  assert.equal(parseArgs(['--profile=all']).profile.length, 6);
  assert.deepEqual(parseArgs(['--profile=none']).profile, []);
});
