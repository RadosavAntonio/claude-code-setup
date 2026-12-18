'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROOT, manifest, tmpHome } = require('./helpers');
const { installFiles } = require('../src/files');
const { upsertBlock, SH, MD } = require('../src/block');
const { buildShellBlock } = require('../src/shellblock');

const install = (home, opts = {}) => installFiles({
  filesDir: path.join(ROOT, 'files'), claudeDir: path.join(home, '.claude'), manifest,
  profiles: [], os: 'macos', ...opts,
});
const read = (home, rel) => fs.readFileSync(path.join(home, '.claude', rel), 'utf8');

test('basics install only basic files', () => {
  const home = tmpHome();
  install(home);
  assert.ok(fs.existsSync(path.join(home, '.claude/hooks/destructive-git-guard.sh')));
  assert.ok(!fs.existsSync(path.join(home, '.claude/hooks/eslint-fix.sh')));
  assert.ok(!fs.existsSync(path.join(home, '.claude/agents/rn-debugger.md')));
  assert.ok(!fs.existsSync(path.join(home, '.claude/commands/updateClaudeNpm.md')), 'maintainer command must never install');
  assert.ok(!fs.existsSync(path.join(home, '.claude/settings.local.json')));
});

test('profiles add their own files', () => {
  const home = tmpHome();
  install(home, { profiles: ['mobile', 'rn'] });
  assert.ok(fs.existsSync(path.join(home, '.claude/hooks/eslint-fix.sh')));
  assert.ok(fs.existsSync(path.join(home, '.claude/agents/reviewer.md')));
  assert.ok(fs.existsSync(path.join(home, '.claude/commands/rn-clean.md')));
});

test('shell scripts are executable', () => {
  const home = tmpHome();
  install(home);
  const mode = fs.statSync(path.join(home, '.claude/hooks/scan-secrets.sh')).mode & 0o111;
  assert.ok(mode);
});

test('running twice changes nothing the second time', () => {
  const home = tmpHome();
  install(home, { profiles: ['mobile'] });
  const second = install(home, { profiles: ['mobile'] });
  assert.ok(second.every((r) => r.kind === 'unchanged'), JSON.stringify(second.filter((r) => r.kind !== 'unchanged')));
});

test('an edited file is backed up before it is replaced', () => {
  const home = tmpHome();
  install(home);
  const f = path.join(home, '.claude/hooks/scan-secrets.sh');
  fs.writeFileSync(f, '#!/bin/sh\necho mine\n');
  install(home);
  assert.ok(fs.existsSync(`${f}.bak`));
  assert.match(fs.readFileSync(`${f}.bak`, 'utf8'), /echo mine/);
});

test('a second backup never overwrites the first', () => {
  const home = tmpHome();
  install(home);
  const f = path.join(home, '.claude/hooks/scan-secrets.sh');
  fs.writeFileSync(f, 'first edit\n'); install(home);
  fs.writeFileSync(f, 'second edit\n'); install(home);
  const baks = fs.readdirSync(path.dirname(f)).filter((n) => n.startsWith('scan-secrets.sh.bak'));
  assert.equal(baks.length, 2);
});

test('dry run writes nothing', () => {
  const home = tmpHome();
  install(home, { dryRun: true, profiles: ['mobile'] });
  assert.ok(!fs.existsSync(path.join(home, '.claude')));
});

test('settings.json: the user keeps their own settings and gets a backup', () => {
  const home = tmpHome();
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(home, '.claude/settings.json'), JSON.stringify({ theme: 'light', permissions: { allow: ['Bash(make:*)'] } }));
  install(home);
  const s = JSON.parse(read(home, 'settings.json'));
  assert.equal(s.theme, 'light');
  assert.ok(s.permissions.allow.includes('Bash(make:*)'));
  assert.ok(s.hooks.PreToolUse.length > 0);
  assert.ok(fs.readdirSync(path.join(home, '.claude')).some((n) => n.startsWith('settings.json.bak')));
});

test('settings.json that is not valid JSON is left alone', () => {
  const home = tmpHome();
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(home, '.claude/settings.json'), '{ not json');
  const res = install(home);
  assert.equal(read(home, 'settings.json'), '{ not json');
  assert.ok(res.some((r) => r.rel === 'settings.json' && r.kind === 'skipped'));
});

test('mirror replaces settings, keeps the chosen preferences, and never leaks the bypass opt in or the other flags', () => {
  const home = tmpHome();
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(home, '.claude/settings.json'), JSON.stringify({ theme: 'light' }));
  install(home, { mirror: true, profiles: ['mobile'] });
  const s = JSON.parse(read(home, 'settings.json'));
  assert.notEqual(s.theme, 'light', 'mirror replaces the file, so the old theme is gone');
  for (const k of ['skipDangerousModePermissionPrompt', 'autoCompactEnabled', 'agentPushNotifEnabled']) assert.ok(!(k in s), `${k} leaked`);
  for (const k of ['model', 'advisorModel', 'modelSettings', 'effortLevel', 'theme']) assert.ok(k in s, `${k} missing`);
});

test('bypass writes the opt in key only when chosen', () => {
  const home = tmpHome();
  install(home, { profiles: ['mobile', 'bypass'] });
  assert.equal(JSON.parse(read(home, 'settings.json')).skipDangerousModePermissionPrompt, true);
});

test('CLAUDE.md: managed block, user text kept, never duplicated, mirror too', () => {
  const home = tmpHome();
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(home, '.claude/CLAUDE.md'), '# My own rules\nBe kind.\n');
  install(home);
  install(home);
  let text = read(home, 'CLAUDE.md');
  assert.match(text, /# My own rules/);
  assert.equal(text.split(MD.start).length - 1, 1, 'exactly one managed block');
  install(home, { mirror: true });
  install(home);
  text = read(home, 'CLAUDE.md');
  assert.equal(text.split(MD.start).length - 1, 1, 'still one block after mirror then normal run');
  assert.doesNotMatch(text, /My own rules/, 'mirror replaces the file');
});

test('upsertBlock adds once, then replaces in place and keeps the user text', () => {
  let t = upsertBlock('line one\n', 'export A=1', SH);
  assert.ok(t.includes(SH.start) && t.includes(SH.end));
  t = upsertBlock(t, 'export A=2', SH);
  assert.equal(t.split(SH.start).length - 1, 1);
  assert.match(t, /A=2/);
  assert.doesNotMatch(t, /A=1/);
  assert.match(t, /^line one/);
});

test('shell block: only what the profiles need, bypass only when chosen', () => {
  const none = buildShellBlock({ profiles: new Set(['base']), extras: new Set() });
  assert.equal(none.trim(), '');
  const mobile = buildShellBlock({ profiles: new Set(['base', 'mobile']), extras: new Set() });
  assert.match(mobile, /GITHUB_PERSONAL_ACCESS_TOKEN="\$\(gh auth token/);
  assert.doesNotMatch(mobile, /dangerously/);
  const android = buildShellBlock({ profiles: new Set(['base', 'android']), extras: new Set(), javaHome: '/j', androidHome: '/a' });
  assert.match(android, /ANDROID_HOME="\/a"/);
  const cr = buildShellBlock({ profiles: new Set(['base']), extras: new Set(['cr']) });
  assert.match(cr, /cr\(\)/);
  assert.doesNotMatch(cr, /dangerously/, 'cr must not smuggle in the bypass flag');
  assert.match(cr, /\[\^A-Za-z0-9_-\]/, 'session names are whitelisted before reaching tmux send-keys');
  const both = buildShellBlock({ profiles: new Set(['base']), extras: new Set(['cr', 'bypass']) });
  assert.match(both, /alias claude="claude --dangerously-skip-permissions"/);
  assert.match(both, /claude --dangerously-skip-permissions --remote-control/);
});

test('CLAUDE.md: rules the user already has are not added a second time', () => {
  const home = tmpHome();
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
  const shipped = fs.readFileSync(path.join(ROOT, 'files/CLAUDE.md'), 'utf8');
  // The user's own copy: same rules, plus one extra line of their own.
  fs.writeFileSync(path.join(home, '.claude/CLAUDE.md'), `${shipped}\n- Something only I need.\n`);
  const before = read(home, 'CLAUDE.md');
  install(home);
  assert.equal(read(home, 'CLAUDE.md'), before, 'file untouched');
  assert.ok(!read(home, 'CLAUDE.md').includes(MD.start), 'no block added');
});

test('CLAUDE.md: a file with other content still gets the block', () => {
  const home = tmpHome();
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(home, '.claude/CLAUDE.md'), '# My own rules\nBe kind.\n');
  install(home);
  assert.ok(read(home, 'CLAUDE.md').includes(MD.start));
  assert.match(read(home, 'CLAUDE.md'), /Be kind/);
});
