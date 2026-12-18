'use strict';

const os = require('os');
const path = require('path');
const { Readable } = require('stream');
const { parseArgs, HELP, PROFILE_IDS, expandProfiles } = require('./args');
const { detectEnv } = require('./detect');
const { acquireTerminal, openTty } = require('./tty');
const { UI, Abort } = require('./ui');
const { createRunner } = require('./exec');
const { buildCtx } = require('./ctx');
const { stepsFor, ALL } = require('./steps');
const { buildPlan } = require('./plan');
const { runSteps, summarise } = require('./run');
const { runDoctor } = require('./doctor');
const { banner, askAnswers, showPlan, customise } = require('./wizard');
const { loadState, saveState } = require('./state');
const { readJson, c } = require('./util');
const { footer } = require('./footer');
const { bypassActive } = require('./bypass');
const { alpacaMode, mayBeLive } = require('./steps/trading');

const ROOT = path.join(__dirname, '..');

function pkgVersion(root = ROOT) {
  return (readJson(path.join(root, 'package.json'), {}) || {}).version || '0.0.0';
}

// npm hides lifecycle output, and its progress spinner redraws the current line
// (checked on npm 11: ESC[1G ESC[0K, many times a second), which would erase a
// prompt. So postinstall never asks anything. It prints one clear hint straight
// to the terminal and exits 0, whatever happens.
function postinstall({ env, claudeDir, version }) {
  try {
    if (env.CI || env.CLAUDE_CODE_SETUP_SKIP === '1' || env.npm_command === 'exec') return 0;
    const prior = loadState(claudeDir);
    if (prior && prior.version === version) return 0;
    const term = openTty();
    if (!term) return 0;
    const cmd = env.npm_config_global === 'true' ? 'claude-code-setup' : 'npx @antonior/claude-code-setup';
    term.output.write([
      '',
      '',
      `  ${c.bold('claude-code-setup is installed.')}`,
      '  Run the guided setup. You choose what you use Claude Code for',
      '  (mobile, video, trading) and it installs and checks everything:',
      '',
      `      ${c.cyan(cmd)}`,
      '',
      c.dim('  Free and open source. Only Claude Code itself needs a Claude plan.'),
      '',
      '',
    ].join('\n'));
    term.close();
  } catch (_) { /* a postinstall hint must never break npm install */ }
  return 0;
}

function listAll(out) {
  out('Profiles: base (always), ' + PROFILE_IDS.join(', '));
  out('');
  out('Steps (id, profiles, title):');
  for (const s of ALL) out(`  ${s.id.padEnd(24)} ${(s.profiles || []).join(',').padEnd(10)} ${s.title}`);
}

async function main(argv, io = {}) {
  const env = io.env || process.env;
  const root = io.root || ROOT;
  const flags = parseArgs(argv);
  const out = io.stdout || ((s) => process.stdout.write(`${s}\n`));
  const version = pkgVersion(root);

  if (flags.errors.length) { flags.errors.forEach((e) => out(c.red(e))); out('Run with --help for the options.'); return 2; }
  if (flags.help) { out(HELP); return 0; }
  if (flags.version) { out(version); return 0; }
  if (flags.list) { listAll(out); return 0; }
  if (env.CLAUDE_CODE_SETUP_SKIP === '1') return 0;

  const home = env.CLAUDE_CODE_SETUP_HOME || os.homedir();
  const claudeDir = path.join(home, '.claude');
  if (flags.postinstall) return postinstall({ env, claudeDir, version });

  const envInfo = detectEnv({ env, home, platform: io.platform, arch: io.arch });
  if (envInfo.os === 'windows' || envInfo.os === 'unsupported') {
    out('This installer needs macOS, Linux or Windows with WSL (the hooks are bash scripts).');
    out('On Windows, install WSL, open it, and run this again inside it.');
    return 1;
  }

  const manifest = readJson(path.join(root, 'manifest.json'));
  if (!manifest) { out('manifest.json is missing from the package. Reinstall it.'); return 1; }

  const interactive = !flags.yes && !flags.profile && !flags.doctor;
  const terminal = io.terminal !== undefined ? io.terminal : acquireTerminal();
  if (!terminal && interactive) {
    out('This needs a terminal to ask you questions. Open a terminal and run:');
    out('  npx @antonior/claude-code-setup');
    out('or choose without questions, for example: --profile=none --yes');
    return 1;
  }

  const ui = new UI({
    input: terminal ? terminal.input : Readable.from([]),
    output: terminal ? terminal.output : process.stdout,
    quiet: Boolean(io.quiet),
  });
  const runner = io.runner || createRunner({
    dryRun: flags.dryRun,
    ttyFd: terminal && terminal.fd !== null ? terminal.fd : null,
    onDry: (cmd) => ui.say(c.dim(`  would run: ${cmd}`)),
  });

  try {
    return await orchestrate({ flags, ui, runner, envInfo, home, claudeDir, root, manifest, version });
  } catch (err) {
    if (err && err.name === 'Abort') { ui.say('\nCancelled. Re run any time; finished steps are skipped.'); return 0; }
    ui.fail(err && err.message ? err.message : String(err));
    return 1;
  } finally {
    ui.close();
    if (terminal) terminal.close();
  }
}

async function orchestrate({ flags, ui, runner, envInfo, home, claudeDir, root, manifest, version }) {
  const prior = loadState(claudeDir);
  const make = (profiles, extras, answers) => withPrior(buildCtx({
    home, claudeDir, filesDir: path.join(root, 'files'), manifest, runner, ui, envInfo,
    profiles, extras, flags, version, answers,
  }));
  const withPrior = (ctx) => { ctx.prior = prior; return ctx; };

  if (flags.doctor) {
    const profiles = flags.profile ? expandProfiles(flags.profile) : (prior ? prior.profiles : []);
    const ctx = make(profiles, prior ? prior.extras : [], {});
    const res = await runDoctor(ctx, stepsFor(ctx));
    ui.say(footer());
    return res.ok ? 0 : 1;
  }

  banner(ui, version);
  const probeCtx = make([], [], {});
  const picked = await askAnswers(ui, { flags, envInfo, bypassActive: bypassActive(probeCtx) });
  if (!picked) return 0;
  const ctx = make(picked.profiles, picked.extras, picked.answers);

  // Safety gate: never skip permission prompts while live trading is possible.
  if (ctx.extras.has('bypass')) {
    const liveNow = Boolean(picked.answers.alpacaLive);
    const liveBefore = Boolean(prior && prior.alpacaLive);
    const liveRegistered = mayBeLive(alpacaMode(ctx));
    if (liveNow || liveBefore || liveRegistered) {
      ctx.extras.delete('bypass');
      ctx.bypassBlocked = true;
      ui.warn('Skipping permission prompts is refused because live trading is active or was set up before. Keeping prompts on.');
    }
  }

  let steps = stepsFor(ctx);
  let only = flags.only;
  if (flags.configOnly) only = ['config-files'];
  if (only) {
    const unknown = only.filter((id) => !ALL.some((s) => s.id === id));
    if (unknown.length) { ui.fail(`Unknown step id: ${unknown.join(', ')}. Run --list to see them.`); return 2; }
    steps = steps.filter((s) => only.includes(s.id));
  }

  const plan = buildPlan(ctx, steps);
  const choice = await showPlan(ui, ctx, plan, { profiles: picked.profiles });
  if (choice === 'cancel') { ui.say('\nNothing was changed.'); return 0; }
  const skip = choice === 'customise' ? await customise(ui, plan) : new Set();

  ui.heading(flags.dryRun ? 'Dry run (nothing will change)' : 'Installing');
  const status = await runSteps(ctx, steps, { skip, only });

  if (!flags.dryRun) {
    saveState(claudeDir, {
      version, os: envInfo.os, profiles: new Set(['base', ...picked.profiles]), extras: [...ctx.extras],
      steps: Object.fromEntries(Object.entries(status).map(([id, r]) => [id, r.status])),
      // Cleared only by a fresh check, never by simply not mentioning trading.
      alpacaLive: (() => {
        const mode = alpacaMode(ctx);
        // No CLI to ask means no fresh answer, so keep what was saved.
        if (mode === null && !ctx.have('claude')) return Boolean(prior && prior.alpacaLive);
        return mayBeLive(mode);
      })(),
    });
  }

  const sum = summarise(status);
  let doctor = { ok: true };
  if (!flags.dryRun) doctor = await runDoctor(ctx, steps.filter((s) => !skip.has(s.id) && !(only && !only.includes(s.id))));

  ui.heading('Summary');
  ui.say(`  ${c.green(String(sum.ok))} installed, ${c.green(String(sum.present))} already there, ${sum.failed.length ? c.red(String(sum.failed.length)) : '0'} failed, ${sum.skipped.length + sum.blocked.length + sum.declined.length} skipped`);
  for (const id of [...sum.failed, ...sum.blocked, ...sum.skipped]) {
    const r = status[id];
    ui.say(`  ${c.yellow('!')} ${id}: ${r.note || r.status}${r.fix ? `\n      ${c.dim('fix:')} ${r.fix}` : ''}`);
  }

  ui.heading('Also');
  ui.say('  Connectors such as Gmail, Slack, Docs and market data (FMP) belong to your claude.ai account,');
  ui.say('  not this computer. Enable the ones you use at claude.ai under Settings, Connectors.');
  if (ctx.results.shellChanged) ui.say('  Open a new terminal so your shell picks up the changes.');
  ui.say('  Start Claude Code once in any folder so it can approve the new MCP servers.');

  ui.say(footer());
  return sum.failed.length || !doctor.ok ? 1 : 0;
}

module.exports = { main, postinstall };
