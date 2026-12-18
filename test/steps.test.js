'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeCtx, NOTHING, machine, tmpHome } = require('./helpers');
const { stepsFor, order, ALL } = require('../src/steps');
const { runSteps, summarise } = require('../src/run');
const { buildPlan } = require('../src/plan');
const { askAnswers, LIVE_PHRASE } = require('../src/wizard');
const { scriptedUi } = require('./helpers');
const { parseArgs, expandProfiles } = require('../src/args');

const ids = (ctx) => stepsFor(ctx).map((s) => s.id);

test('basics only: no mobile, video or trading steps', () => {
  const { ctx } = makeCtx();
  const got = ids(ctx);
  assert.ok(got.includes('mcp-transcript-search'));
  assert.ok(!got.some((i) => /xcode|android|video|alpaca|maverick|gh|plugins/.test(i)));
});

test('rn pulls in the mobile layer, ios and android only when chosen', () => {
  const { ctx } = makeCtx({ profiles: expandProfiles(['rn']) });
  const got = ids(ctx);
  assert.ok(got.includes('gh') && got.includes('plugins') && got.includes('mcp-context7'));
  assert.ok(got.includes('watchman') && got.includes('ts-language-server'));
  assert.ok(!got.includes('xcode') && !got.includes('jdk'));
});

test('ios steps never appear on Linux', () => {
  const { ctx } = makeCtx({ profiles: ['mobile', 'ios'], envInfo: { os: 'linux' } });
  assert.ok(!ids(ctx).some((i) => /xcode|ios|cocoapods/.test(i)));
});

test('everything selected gives all seven MCP steps', () => {
  const { ctx } = makeCtx({ profiles: ['mobile', 'rn', 'ios', 'android', 'video', 'trading'] });
  const mcps = stepsFor(ctx).filter((s) => s.mcp).map((s) => s.mcp).sort();
  assert.deepEqual(mcps, ['XcodeBuildMCP', 'alpaca', 'android', 'claude-video-vision', 'context7', 'maverick', 'transcript-search']);
});

test('order: a step always comes after what it requires', () => {
  const { ctx } = makeCtx({ profiles: ['mobile', 'rn', 'ios', 'android', 'video', 'trading'] });
  const list = stepsFor(ctx);
  const pos = Object.fromEntries(list.map((s, i) => [s.id, i]));
  for (const s of list) for (const r of s.requires || []) if (r in pos) assert.ok(pos[r] < pos[s.id], `${s.id} before ${r}`);
});

test('a dependency cycle is reported, not looped on', () => {
  const a = { id: 'a', requires: ['b'] };
  const b = { id: 'b', requires: ['a'] };
  assert.throws(() => order([a, b]), /cycle/i);
});

test('the maverick answer removes the maverick step', () => {
  const { ctx } = makeCtx({ profiles: ['trading'], answers: { maverick: false } });
  assert.ok(!ids(ctx).includes('mcp-maverick'));
  assert.ok(ids(ctx).includes('mcp-alpaca'));
});

test('tmux is only installed when the cr launcher is chosen', () => {
  assert.ok(!ids(makeCtx().ctx).includes('tmux'));
  assert.ok(ids(makeCtx({ extras: ['cr'] }).ctx).includes('tmux'));
});

test('a failed dependency blocks what needs it, and says so', async () => {
  const { ctx } = makeCtx({ profiles: ['mobile'], flags: { yes: true }, handler: machine({ brewInstallFails: true }) });
  const steps = stepsFor(ctx);
  const status = await runSteps(ctx, steps);
  assert.equal(status.gh.status, 'failed');
  assert.equal(status['gh-login'].status, 'blocked');
});

test('with --yes, logins are skipped (not failed) and nothing prompts', async () => {
  const { ctx } = makeCtx({ profiles: ['mobile'], flags: { yes: true }, handler: machine({ installed: ['claude'] }) });
  const status = await runSteps(ctx, stepsFor(ctx));
  assert.equal(status['claude-login'].status, 'skipped');
  assert.equal(status['gh-login'].status, 'skipped');
});

test('unattended steps run before steps that need the person', async () => {
  const { ctx } = makeCtx({ profiles: ['mobile'], flags: { yes: true, dryRun: true }, handler: machine() });
  const order = [];
  const steps = stepsFor(ctx).map((s) => ({ ...s, detect: () => false, verify: async () => ({ ok: true }), install: async () => { order.push(s.id); return { ok: true }; } }));
  await runSteps(ctx, steps);
  const firstAuth = order.findIndex((i) => ['claude-login', 'gh-login', 'mcp-context7'].includes(i));
  const lastAuto = Math.max(...order.map((i, n) => (['homebrew', 'jq', 'git', 'python3', 'claude-cli', 'config-files', 'shell-block', 'gh'].includes(i) ? n : -1)));
  assert.ok(firstAuth > lastAuto, order.join(' > '));
});

test('already installed steps are skipped without running install', async () => {
  const { ctx, runner } = makeCtx({ flags: { yes: true }, handler: () => ({ status: 0, stdout: '{"loggedIn":true}' }) });
  const status = await runSteps(ctx, stepsFor(ctx).filter((s) => !s.always));
  assert.ok(Object.values(status).every((r) => r.status === 'present'), JSON.stringify(status));
  assert.equal(runner.ran().length, 0, 'nothing should have been run');
});

test('plan counts only what is left to do and lists the accounts', () => {
  const { ctx } = makeCtx({ profiles: ['mobile', 'ios', 'trading'], handler: NOTHING });
  const plan = buildPlan(ctx, stepsFor(ctx));
  assert.ok(plan.accounts.includes('claude') && plan.accounts.includes('github'));
  assert.ok(plan.accounts.includes('apple') && plan.accounts.includes('alpaca'));
  assert.ok(!plan.accounts.includes('gemini'), 'no Gemini key unless cloud audio is chosen');
  assert.ok(plan.sizeMB > 10000, 'Xcode alone is about 12 GB');
  assert.ok(plan.sudo.length > 0);
});

// ---- trading safety -------------------------------------------------------

const alpacaCtx = (lines, extra = {}) => makeCtx({ profiles: ['trading'], lines, handler: NOTHING, ...extra });

test('alpaca: keys go to claude mcp add-json env and nowhere else; paper by default', async () => {
  const { ctx, runner, home } = alpacaCtx(['KEYID123', 'SECRET456']);
  const step = ALL.find((s) => s.id === 'mcp-alpaca');
  const res = await step.install(ctx);
  assert.ok(res.ok);
  const call = runner.calls.find((c) => c.cmd === 'claude' && c.args[1] === 'add-json');
  assert.equal(call.args[3], '-', 'config is read from stdin');
  assert.ok(!call.args.join(' ').includes('KEYID123'), 'the key must never be on the command line');
  const cfg = JSON.parse(call.opts.input);
  assert.equal(cfg.env.ALPACA_API_KEY, 'KEYID123');
  assert.equal(cfg.env.ALPACA_PAPER_TRADE, 'true');
  const leaked = [];
  const scan = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? scan(path.join(d, e.name)) : /KEYID123|SECRET456/.test(fs.readFileSync(path.join(d, e.name), 'utf8')) && leaked.push(e.name)));
  scan(home);
  assert.deepEqual(leaked, [], 'no key may be written to disk by us');
});

test('alpaca: an empty key skips cleanly', async () => {
  const { ctx, runner } = alpacaCtx(['']);
  const res = await ALL.find((s) => s.id === 'mcp-alpaca').install(ctx);
  assert.equal(res.skipped, true);
  assert.ok(!runner.calls.some((c) => c.args && c.args[1] === 'add-json'));
});

test('alpaca: live mode only when explicitly set', async () => {
  const { ctx, runner } = alpacaCtx(['K', 'S'], { answers: { alpacaLive: true } });
  await ALL.find((s) => s.id === 'mcp-alpaca').install(ctx);
  const call = runner.calls.find((c) => c.args && c.args[1] === 'add-json');
  assert.equal(JSON.parse(call.opts.input).env.ALPACA_PAPER_TRADE, 'false');
});

test('wizard: live trading needs the exact typed phrase', async () => {
  const flow = (typed) => ['y', '3', '', 'y', '', 'y', typed]; // os, use case 3 (trading), maverick y, extras none, live y, phrase
  const wrong = await askAnswers(scriptedUi(['y', '3', 'y', '', '1', 'y', 'yes please']), { flags: parseArgs([]), envInfo: { os: 'macos', arch: 'arm64', shell: 'zsh' } });
  assert.equal(wrong.answers.alpacaLive, false);
  const right = await askAnswers(scriptedUi(['y', '3', 'y', '', '1', 'y', LIVE_PHRASE]), { flags: parseArgs([]), envInfo: { os: 'macos', arch: 'arm64', shell: 'zsh' } });
  assert.equal(right.answers.alpacaLive, true);
  void flow;
});

test('wizard: live trading is refused together with bypass mode', async () => {
  const res = await askAnswers(scriptedUi(['y', '3', 'y', '', '2', 'y', 'y', LIVE_PHRASE]), { flags: parseArgs([]), envInfo: { os: 'macos', arch: 'arm64', shell: 'zsh' } });
  assert.ok(res.extras.includes('bypass'));
  assert.equal(res.answers.alpacaLive, false);
});

test('wizard: Everything selects every profile; none selects basics only', async () => {
  const env = { os: 'macos', arch: 'arm64', shell: 'zsh' };
  const all = await askAnswers(scriptedUi(['y', '4', '', '', '1', 'n']), { flags: parseArgs([]), envInfo: env });
  assert.deepEqual(all.profiles.sort(), ['android', 'ios', 'mobile', 'rn', 'trading', 'video'].sort());
  const none = await askAnswers(scriptedUi(['y', 'none', '', '', '1']), { flags: parseArgs([]), envInfo: env });
  assert.deepEqual(none.profiles, []);
});

test('wizard: Everything on Linux leaves out iOS', async () => {
  const res = await askAnswers(scriptedUi(['y', '4', '', '', '1', 'n']), { flags: parseArgs([]), envInfo: { os: 'linux', arch: 'x64', shell: 'bash' } });
  assert.ok(!res.profiles.includes('ios'));
});

test('video config is written once and never overwritten', async () => {
  const home = tmpHome();
  const { ctx } = makeCtx({ profiles: ['video'], home, answers: { videoBackend: 'local', whisperModel: 'large-v3-turbo' } });
  const step = ALL.find((s) => s.id === 'video-config');
  await step.install(ctx);
  const f = path.join(home, '.claude-video-vision', 'config.json');
  assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).whisper_model, 'large-v3-turbo');
  assert.equal(step.detect(ctx), true, 'second run sees it and skips');
});

test('secrets: a refused stdin registration fails closed and never falls back to argv', async () => {
  const handler = (kind, cmd, args) => (cmd === 'claude' && args[1] === 'add-json' ? { status: 1, stderr: 'Reading the JSON from stdin is refused inside a Claude Code session' } : NOTHING(kind, cmd, args));
  const { ctx, runner } = makeCtx({ profiles: ['trading'], lines: ['KEYID123', 'SECRET456'], handler });
  const res = await ALL.find((s) => s.id === 'mcp-alpaca').install(ctx);
  assert.equal(res.ok, false);
  assert.match(res.note, /normal terminal/);
  const onArgv = runner.calls.filter((c) => (c.args || []).join(' ').includes('KEYID123'));
  assert.equal(onArgv.length, 0);
});

test('secrets: dry run never asks for a key and shows only redacted values', async () => {
  const { ctx, runner, ui } = makeCtx({ profiles: ['trading'], flags: { dryRun: true }, lines: ['SHOULDNOTBEREAD'], handler: NOTHING });
  const res = await ALL.find((s) => s.id === 'mcp-alpaca').install(ctx);
  assert.ok(res.ok);
  assert.doesNotMatch(ui.text(), /SHOULDNOTBEREAD/);
  assert.match(ui.text(), /<hidden>/);
  assert.ok(runner.calls.every((c) => !(c.args || []).join(' ').includes('SHOULDNOTBEREAD')));
});

test('alpaca: switching mode needs a confirmation and is skipped with --yes', async () => {
  const registeredLive = (kind, cmd, args) => (cmd === 'claude' && args[1] === 'get' && args[2] === 'alpaca'
    ? { status: 0, stdout: 'Environment:\n  ALPACA_PAPER_TRADE=false\n' } : NOTHING(kind, cmd, args));
  const step = ALL.find((s) => s.id === 'mcp-alpaca');
  const { ctx, runner } = makeCtx({ profiles: ['trading'], flags: { yes: true }, handler: registeredLive });
  assert.equal(step.detect(ctx), false, 'live is registered but paper is wanted, so it is not "already done"');
  const res = await step.install(ctx);
  assert.equal(res.skipped, true);
  assert.ok(!runner.ran().some((c) => /mcp remove/.test(c)), 'never removes a server without asking');
});

test('bypass is refused when live trading is registered', async () => {
  const { main } = require('../src/cli');
  const { createFake } = require('../src/exec');
  const { Readable } = require('stream');
  const { sink, ROOT } = require('./helpers');
  const runner = createFake((kind, cmd, args) => {
    if (kind === 'have' && cmd === 'claude') return { status: 0 };
    if (cmd === 'claude' && args[1] === 'get' && args[2] === 'alpaca') return { status: 0, stdout: 'ALPACA_PAPER_TRADE=false' };
    return NOTHING(kind, cmd, args);
  });
  const output = sink();
  const home = tmpHome();
  await main(['--profile=trading', '--bypass', '--yes', '--dry-run'], { env: { CLAUDE_CODE_SETUP_HOME: home }, root: ROOT, runner, platform: 'darwin', arch: 'arm64', terminal: { fd: null, input: Readable.from([]), output, close() {} }, stdout: () => {} });
  assert.match(output.text(), /refused because live trading/);
});

test('end to end: every profile on a blank Mac registers all seven MCP servers and fails nothing', async () => {
  const home = tmpHome();
  fs.mkdirSync(path.join(home, 'Library/Android/sdk/platform-tools'), { recursive: true });
  fs.writeFileSync(path.join(home, 'Library/Android/sdk/platform-tools/adb'), '');
  const base = machine({ xcode: true, installed: ['claude'] });
  const handler = Object.assign((kind, cmd, args) => {
    if (cmd === 'bash' && /avdmanager create/.test(args[1] || '')) fs.mkdirSync(path.join(home, '.android/avd'), { recursive: true });
    return base(kind, cmd, args);
  }, { mcps: base.mcps, plugins: base.plugins });
  const { ctx } = makeCtx({ profiles: ['mobile', 'rn', 'ios', 'android', 'video', 'trading'], handler, home });
  ctx.ui.secret = async (q) => (/Alpaca API key/.test(q) ? 'KEY' : /Alpaca API secret/.test(q) ? 'SECRET' : '');
  const status = await runSteps(ctx, stepsFor(ctx));
  const bad = Object.entries(status).filter(([, r]) => ['failed', 'blocked'].includes(r.status)).map(([id, r]) => `${id}: ${r.status} ${r.note || ''}`);
  assert.deepEqual(bad, [], bad.join('\n'));
  assert.deepEqual([...handler.mcps].sort(), ['XcodeBuildMCP', 'alpaca', 'android', 'claude-video-vision', 'context7', 'maverick', 'transcript-search']);
  const need = Object.keys(ctx.manifest.settings.plugins);
  assert.deepEqual([...handler.plugins].map((p) => p).sort(), need.sort(), 'all eight plugins installed');
  assert.equal(summarise(status).failed.length, 0);
});

test('end to end: a second run on the same machine changes nothing', async () => {
  const home = tmpHome();
  fs.mkdirSync(path.join(home, 'Library/Android/sdk/platform-tools'), { recursive: true });
  fs.writeFileSync(path.join(home, 'Library/Android/sdk/platform-tools/adb'), '');
  fs.mkdirSync(path.join(home, '.android/avd'), { recursive: true });
  const handler = machine({ xcode: true, installed: ['claude'] });
  const mk = () => {
    const m = makeCtx({ profiles: ['mobile', 'rn', 'ios', 'android', 'video', 'trading'], handler, home });
    m.ctx.ui.secret = async (q) => (/Alpaca API key/.test(q) ? 'KEY' : /Alpaca API secret/.test(q) ? 'SECRET' : '');
    return m;
  };
  await runSteps(mk().ctx, stepsFor(mk().ctx));
  const second = mk();
  const before = second.runner.calls.length;
  const status = await runSteps(second.ctx, stepsFor(second.ctx));
  const acted = Object.entries(status).filter(([id, r]) => r.status === 'ok' && !['config-files', 'shell-block'].includes(id));
  assert.deepEqual(acted.map(([id]) => id), [], 'nothing but the always-run config steps should act');
  assert.ok(second.runner.calls.length >= before);
});

test('an optional step that cannot finish is a warning, never a failure', async () => {
  const { ctx } = makeCtx({ profiles: ['android'], flags: { yes: true }, handler: machine({ installed: ['claude'] }) });
  const avd = { ...ALL.find((s) => s.id === 'android-avd'), requires: [], detect: () => false, install: async () => ({ ok: true }), verify: async () => ({ ok: false, detail: 'no device', optional: true }) };
  const status = await runSteps(ctx, [avd]);
  assert.equal(status['android-avd'].status, 'skipped');
  assert.equal(summarise(status).failed.length, 0);
});

// ---- live trading and bypass gates, re run safety --------------------------

test('gate: live trading is refused inside the Alpaca step when bypass is already set up', async () => {
  const home = tmpHome();
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(home, '.claude/settings.json'), JSON.stringify({ skipDangerousModePermissionPrompt: true }));
  const { ctx, runner } = makeCtx({ profiles: ['trading'], home, answers: { alpacaLive: true }, lines: ['K', 'S'], handler: machine() });
  const res = await ALL.find((s) => s.id === 'mcp-alpaca').install(ctx);
  assert.equal(res.skipped, true);
  assert.match(res.note, /refused while permission prompts are skipped/);
  assert.ok(!runner.calls.some((c) => c.args && c.args[1] === 'add-json'), 'nothing registered');
});

test('gate: a bypass alias in the shell config also blocks live trading', async () => {
  const home = tmpHome();
  fs.writeFileSync(path.join(home, '.zshrc'), 'alias claude="claude --dangerously-skip-permissions"\n');
  const { ctx } = makeCtx({ profiles: ['trading'], home, answers: { alpacaLive: true }, handler: machine() });
  const res = await ALL.find((s) => s.id === 'mcp-alpaca').install(ctx);
  assert.equal(res.skipped, true);
});

test('gate: the wizard refuses live trading when bypass is already active on this machine', async () => {
  const env = { os: 'macos', arch: 'arm64', shell: 'zsh' };
  const res = await askAnswers(scriptedUi(['y', '3', 'y', '', '1', 'y', LIVE_PHRASE]), { flags: parseArgs([]), envInfo: env, bypassActive: true });
  assert.equal(res.answers.alpacaLive, false);
});

test('gate: an Alpaca server whose mode cannot be read counts as possibly live', () => {
  const { alpacaMode, mayBeLive } = require('../src/steps/trading');
  const reg = (stdout) => makeCtx({ handler: (k, cmd, args) => (cmd === 'claude' && args[2] === 'alpaca' ? { status: 0, stdout } : { status: 0 }) }).ctx;
  assert.equal(alpacaMode(reg('ALPACA_PAPER_TRADE=true')), 'paper');
  assert.equal(alpacaMode(reg('ALPACA_PAPER_TRADE=false')), 'live');
  assert.equal(alpacaMode(reg('Environment:\n  SOMETHING=else')), 'unknown');
  assert.equal(alpacaMode(reg('ALPACA_PAPER_TRADE=maybe')), 'unknown');
  assert.equal(mayBeLive('unknown'), true);
  assert.equal(mayBeLive('paper'), false);
  assert.equal(mayBeLive(null), false);
});

test('re run: adding a profile later keeps the shell lines from the earlier run', async () => {
  const home = tmpHome();
  const first = makeCtx({ profiles: ['mobile', 'android'], home, handler: machine() });
  first.ctx.results.androidHome = '/sdk';
  await ALL.find((s) => s.id === 'shell-block').install(first.ctx);
  const text1 = fs.readFileSync(path.join(home, '.zshrc'), 'utf8');
  assert.match(text1, /ANDROID_HOME/);
  assert.match(text1, /GITHUB_PERSONAL_ACCESS_TOKEN/);

  const second = makeCtx({ profiles: ['trading'], home, handler: machine() });
  second.ctx.prior = { profiles: ['mobile', 'android'], extras: [] };
  second.ctx.results.androidHome = '/sdk';
  await ALL.find((s) => s.id === 'shell-block').install(second.ctx);
  const text2 = fs.readFileSync(path.join(home, '.zshrc'), 'utf8');
  assert.match(text2, /ANDROID_HOME/, 'Android lines survived the later run');
  assert.match(text2, /GITHUB_PERSONAL_ACCESS_TOKEN/);
  assert.equal(text2.split('>>> claude-code-setup >>>').length - 1, 1, 'still exactly one block');
});

test('re run: bypass from an earlier run is not carried over unless asked for again', async () => {
  const home = tmpHome();
  const { ctx, ui } = makeCtx({ profiles: ['trading'], home, handler: machine() });
  ctx.prior = { profiles: [], extras: ['bypass', 'cr'] };
  await ALL.find((s) => s.id === 'shell-block').install(ctx);
  const rc = fs.readFileSync(path.join(home, '.zshrc'), 'utf8');
  assert.doesNotMatch(rc, /dangerously-skip-permissions/, 'an old bypass is dropped');
  assert.match(rc, /cr\(\)/, 'a harmless extra like cr is kept');
  assert.match(ui.text(), /now off: the alias was removed/);
  const again = makeCtx({ profiles: ['trading'], extras: ['bypass'], home, handler: machine() });
  again.ctx.prior = ctx.prior;
  await ALL.find((s) => s.id === 'shell-block').install(again.ctx);
  assert.match(fs.readFileSync(path.join(home, '.zshrc'), 'utf8'), /alias claude="claude --dangerously-skip-permissions"/);
});

test('re run: a blocked bypass alias is not carried over from the saved state', async () => {
  const home = tmpHome();
  const { ctx } = makeCtx({ profiles: ['trading'], home, handler: machine() });
  ctx.prior = { profiles: [], extras: ['bypass'] };
  ctx.bypassBlocked = true;
  await ALL.find((s) => s.id === 'shell-block').install(ctx);
  const rc = fs.existsSync(path.join(home, '.zshrc')) ? fs.readFileSync(path.join(home, '.zshrc'), 'utf8') : '';
  assert.doesNotMatch(rc, /dangerously-skip-permissions/);
});

test('bypass screen: shows pros and cons, defaults to No, and needs a second yes', async () => {
  const { askBypass } = require('../src/wizard');
  const ui = scriptedUi(['']);
  assert.equal(await askBypass(ui), false, 'Enter means no');
  const text = ui.text();
  assert.match(text, /Pros/);
  assert.match(text, /Cons/);
  assert.match(text, /prompt injection/);
  assert.match(text, /safety hooks installed here still run/);
  assert.equal(await askBypass(scriptedUi(['2', 'n'])), false, 'a yes that is not confirmed is a no');
  assert.equal(await askBypass(scriptedUi(['2', 'y'])), true);
});

test('bypass is not asked again when --bypass was passed, and never with --yes alone', async () => {
  const env = { os: 'macos', arch: 'arm64', shell: 'zsh' };
  const viaFlag = await askAnswers(scriptedUi(['y', 'none', '']), { flags: parseArgs(['--bypass']), envInfo: env });
  assert.ok(viaFlag.extras.includes('bypass'));
  const yes = await askAnswers(scriptedUi([]), { flags: parseArgs(['--yes']), envInfo: env });
  assert.ok(!yes.extras.includes('bypass'));
});

test('bypass detection: defaultMode, any rc file, the cr launcher, but not comments', () => {
  const { bypassActive } = require('../src/bypass');
  const at = (setup) => { const home = tmpHome(); setup(home); return makeCtx({ home }).ctx; };
  assert.equal(bypassActive(at(() => {})), false);
  assert.equal(bypassActive(at((h) => { fs.mkdirSync(path.join(h, '.claude')); fs.writeFileSync(path.join(h, '.claude/settings.json'), JSON.stringify({ permissions: { defaultMode: 'bypassPermissions' } })); })), true);
  assert.equal(bypassActive(at((h) => fs.writeFileSync(path.join(h, '.bashrc'), 'claude() { command claude --dangerously-skip-permissions "$@"; }\n'))), true);
  assert.equal(bypassActive(at((h) => fs.writeFileSync(path.join(h, '.zprofile'), 'alias c="claude --permission-mode bypassPermissions"\n'))), true);
  assert.equal(bypassActive(at((h) => fs.writeFileSync(path.join(h, '.bash_aliases'), 'alias c="claude --permission-mode \'bypassPermissions\'"\n'))), true, 'a quoted value still counts');
  assert.equal(bypassActive(at((h) => fs.writeFileSync(path.join(h, '.bash_aliases'), 'alias c="claude --permission-mode bypassPermissions"\n'))), true);
  assert.equal(bypassActive(at((h) => fs.writeFileSync(path.join(h, '.zshrc'), 'alias claude="claude \\\n  --dangerously-skip-permissions"\n'))), true, 'a continued line');
  assert.equal(bypassActive(at((h) => { fs.mkdirSync(path.join(h, '.config/fish'), { recursive: true }); fs.writeFileSync(path.join(h, '.config/fish/config.fish'), 'alias claude "claude --dangerously-skip-permissions"\n'); })), true, 'fish');
  assert.equal(bypassActive(at((h) => fs.writeFileSync(path.join(h, '.zshrc'), '# alias claude="claude --dangerously-skip-permissions"\n'))), false, 'a comment is not an active setting');
});

test('alpaca mode: only the CLI saying "no such server" means not registered', () => {
  const { alpacaMode } = require('../src/steps/trading');
  const probe = (res, claude = true) => makeCtx({ handler: (k, cmd, args) => (k === 'have' ? { status: claude ? 0 : 1 } : (cmd === 'claude' && args[2] === 'alpaca' ? res : { status: 0 })) }).ctx;
  assert.equal(alpacaMode(probe({ status: 1, stderr: 'No MCP server named "alpaca". Run `claude mcp add` to add one.' })), null);
  assert.equal(alpacaMode(probe({ status: 1, stderr: 'spawn error' })), 'unknown');
  assert.equal(alpacaMode(probe({ status: 1 }, false)), null, 'no claude CLI yet means nothing registered');
});

test('no claude CLI but a Claude config exists: alpaca mode is unknown, not "not registered"', () => {
  const { alpacaMode } = require('../src/steps/trading');
  const home = tmpHome();
  const none = makeCtx({ home, handler: (k) => (k === 'have' ? { status: 1 } : {}) }).ctx;
  assert.equal(alpacaMode(none), null, 'fresh machine');
  fs.writeFileSync(path.join(home, '.claude.json'), '{}');
  assert.equal(alpacaMode(none), 'unknown', 'config left over from an earlier install');
});

test('shell block: dropping the last line empties an old block, and bypass off is explained after the rewrite', async () => {
  const home = tmpHome();
  const first = makeCtx({ profiles: ['mobile'], extras: ['bypass'], home, handler: machine() });
  await ALL.find((s) => s.id === 'shell-block').install(first.ctx);
  assert.match(fs.readFileSync(path.join(home, '.zshrc'), 'utf8'), /dangerously-skip-permissions/);
  const second = makeCtx({ profiles: ['mobile'], home, handler: machine() });
  second.ctx.prior = { profiles: ['mobile'], extras: ['bypass'] };
  await ALL.find((s) => s.id === 'shell-block').install(second.ctx);
  assert.doesNotMatch(fs.readFileSync(path.join(home, '.zshrc'), 'utf8'), /dangerously-skip-permissions/);
  assert.match(second.ui.text(), /now off: the alias was removed/);
  assert.match(second.ui.text(), /skipDangerousModePermissionPrompt.*left as it is/);
});

test('shell block: lines the user already has by hand are not added a second time', async () => {
  const home = tmpHome();
  const step = ALL.find((s) => s.id === 'shell-block');
  const probe = makeCtx({ profiles: ['mobile'], home, handler: machine() });
  // First run in an empty home to learn exactly which lines the step wants.
  await step.install(probe.ctx);
  const block = fs.readFileSync(path.join(home, '.zshrc'), 'utf8');
  const own = block.split('\n').filter((l) => l && !l.startsWith('# >>>') && !l.startsWith('# <<<')).join('\n') + '\n';

  const home2 = tmpHome();
  fs.writeFileSync(path.join(home2, '.zshrc'), `# my own config\n${own}`);
  const before = fs.readFileSync(path.join(home2, '.zshrc'), 'utf8');
  const again = makeCtx({ profiles: ['mobile'], home: home2, handler: machine() });
  const res = await step.install(again.ctx);
  assert.match(res.note, /already has these lines/);
  assert.equal(fs.readFileSync(path.join(home2, '.zshrc'), 'utf8'), before, 'rc file untouched');
  assert.equal((await step.verify(again.ctx)).ok, true, 'doctor is satisfied too');
});

test('shell block: a config that lacks the lines still gets the block', async () => {
  const home = tmpHome();
  fs.writeFileSync(path.join(home, '.zshrc'), 'export FOO=1\n');
  const { ctx } = makeCtx({ profiles: ['mobile'], home, handler: machine() });
  const step = ALL.find((s) => s.id === 'shell-block');
  await step.install(ctx);
  const text = fs.readFileSync(path.join(home, '.zshrc'), 'utf8');
  assert.match(text, />>> claude-code-setup >>>/);
  assert.match(text, /export FOO=1/);
});
