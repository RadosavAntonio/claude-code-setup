'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ROOT, manifest } = require('./helpers');
const { compose, merge } = require('../src/settings');
const { readJson } = require('../src/util');

const shipped = readJson(path.join(ROOT, 'files', 'settings.json'));
const hookCommands = (frag) => Object.values(frag.hooks || {}).flat().flatMap((g) => g.hooks.map((h) => h.command));

test('basics only: safety hooks yes, mobile and video hooks no', () => {
  const { fragment } = compose(shipped, manifest, [], 'macos');
  const cmds = hookCommands(fragment).join('\n');
  assert.match(cmds, /destructive-git-guard/);
  assert.match(cmds, /scan-secrets/);
  assert.doesNotMatch(cmds, /eslint-fix|stop-verify|check-dep/);
  assert.doesNotMatch(cmds, /is_video/);
});

test('protect-files is part of the basics', () => {
  const { fragment } = compose(shipped, manifest, [], 'macos');
  // protect-files.sh moved to base: it must be present with no profiles chosen.
  assert.match(hookCommands(fragment).join('\n'), /protect-files/);
});

test('mobile adds the JS hooks, video adds the FPS reminder', () => {
  const mobile = hookCommands(compose(shipped, manifest, ['mobile'], 'macos').fragment).join('\n');
  assert.match(mobile, /eslint-fix/);
  assert.match(mobile, /stop-verify/);
  assert.match(mobile, /check-dep/);
  const video = hookCommands(compose(shipped, manifest, ['video'], 'macos').fragment).join('\n');
  assert.match(video, /is_video/);
});

test('model, advisor, model settings, effort and theme ship; the other personal flags do not', () => {
  const all = ['mobile', 'rn', 'ios', 'android', 'video', 'trading'];
  const { fragment } = compose(shipped, manifest, all, 'macos');
  for (const k of ['model', 'advisorModel', 'modelSettings', 'theme', 'effortLevel']) assert.ok(k in fragment, `${k} missing`);
  for (const k of ['agentPushNotifEnabled', 'autoCompactEnabled']) assert.ok(!(k in fragment), `${k} leaked`);
  assert.deepEqual(compose(shipped, manifest, [], 'macos').fragment.model, shipped.model, 'basics alone include them too');
});

test('a user who already chose a model or theme keeps their own', () => {
  const { fragment } = compose(shipped, manifest, [], 'macos');
  const { merged } = merge({ model: 'opus', theme: 'light' }, fragment);
  assert.equal(merged.model, 'opus');
  assert.equal(merged.theme, 'light');
  assert.equal(merged.advisorModel, shipped.advisorModel, 'what they did not set is filled in');
});

test('bypass is opt in only', () => {
  const all = ['mobile', 'rn', 'ios', 'android', 'video', 'trading'];
  assert.ok(!('skipDangerousModePermissionPrompt' in compose(shipped, manifest, all, 'macos').fragment));
  assert.equal(compose(shipped, manifest, [...all, 'bypass'], 'macos').fragment.skipDangerousModePermissionPrompt, true);
});

test('permissions follow the profiles', () => {
  const allow = (p) => compose(shipped, manifest, p, 'macos').fragment.permissions.allow;
  assert.ok(!allow([]).some((a) => a.startsWith('Bash(adb')));
  assert.ok(allow(['android']).some((a) => a.startsWith('Bash(adb')));
  assert.ok(allow(['ios']).some((a) => a.startsWith('Bash(xcodebuild')));
  assert.ok(!allow(['android']).some((a) => a.startsWith('Bash(xcodebuild')));
  assert.ok(compose(shipped, manifest, [], 'macos').fragment.permissions.deny.length > 0);
});

test('plugins follow the profiles', () => {
  const plugins = (p) => Object.keys(compose(shipped, manifest, p, 'macos').fragment.enabledPlugins || {});
  assert.deepEqual(plugins([]), []);
  assert.ok(plugins(['ios']).includes('swift-lsp@claude-plugins-official'));
  assert.ok(!plugins(['mobile']).includes('swift-lsp@claude-plugins-official'));
  assert.ok(plugins(['rn']).includes('typescript-lsp@claude-plugins-official'));
});

test('macOS only sound hook is dropped on Linux', () => {
  const linux = hookCommands(compose(shipped, manifest, [], 'linux').fragment).join('\n');
  assert.doesNotMatch(linux, /notify-sound/);
});

test('merge is idempotent and never changes what the user already has', () => {
  const { fragment } = compose(shipped, manifest, ['mobile', 'rn'], 'macos');
  const mine = {
    theme: 'light',
    model: 'opus',
    permissions: { allow: ['Bash(make:*)'], deny: ['Bash(curl *)'] },
    hooks: { Stop: [{ hooks: [{ type: 'command', command: '~/my-own-hook.sh' }] }] },
    enabledPlugins: { 'hookify@claude-plugins-official': false },
  };
  const once = merge(mine, fragment).merged;
  const twice = merge(once, fragment);
  assert.deepEqual(twice.merged, once);
  assert.equal(twice.added.length, 0);
  assert.equal(once.theme, 'light');
  assert.equal(once.model, 'opus');
  assert.ok(once.permissions.allow.includes('Bash(make:*)'));
  assert.ok(once.permissions.deny.includes('Bash(curl *)'));
  assert.equal(once.enabledPlugins['hookify@claude-plugins-official'], false, 'a plugin the user disabled stays disabled');
  assert.ok(once.hooks.Stop.some((g) => g.hooks.some((h) => h.command === '~/my-own-hook.sh')));
});

test('merge into an empty file works', () => {
  const { fragment } = compose(shipped, manifest, [], 'macos');
  const { merged } = merge({}, fragment);
  assert.ok(merged.statusLine);
  assert.equal(merged.cleanupPeriodDays, 365);
});
