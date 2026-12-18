'use strict';

const fs = require('fs');
const path = require('path');
const { formulaStep, mcpStep } = require('./helpers');
const { installFiles, included } = require('../files');
const { SH, upsertBlock, coversLines } = require('../block');
const { buildShellBlock } = require('../shellblock');
const { readText, backup } = require('../util');

const BREW_URL = 'https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh';

function brewShellenvPath(ctx) {
  for (const p of ['/opt/homebrew/bin/brew', '/usr/local/bin/brew', '/home/linuxbrew/.linuxbrew/bin/brew']) {
    if (ctx.exists(p)) return p;
  }
  return null;
}

// macOS ships a /usr/bin/python3 stub that opens an install dialog when run
// before the command line tools exist. Never execute it; check the path first.
function pythonPresent(ctx) {
  const r = ctx.probe('bash', ['-lc', 'command -v python3']);
  const p = r.stdout.trim();
  if (r.status !== 0 || !p) return false;
  if (p === '/usr/bin/python3' && ctx.os === 'macos') return ctx.probe('xcode-select', ['-p']).status === 0;
  return true;
}

const homebrew = {
  id: 'homebrew',
  title: 'Homebrew (package manager)',
  profiles: ['base'],
  os: ['macos', 'linux'],
  phase: 'auto',
  requires: [],
  needs: ['Your computer password (the official installer asks for it)', 'About 5 minutes'],
  sizeMB: 600,
  sudo: true,
  detect: (ctx) => ctx.have('brew'),
  async install(ctx) {
    ctx.ui.say(`  Running the official Homebrew installer (${BREW_URL})`);
    if (ctx.flags.yes) return { ok: false, skipped: true, note: 'needs your password, run it yourself: https://brew.sh' };
    const r = await ctx.ui.interactive(async () => ctx.run('bash', ['-c', `/bin/bash -c "$(curl -fsSL ${BREW_URL})"`], { inherit: true }));
    return { ok: r.status === 0, note: r.status === 0 ? '' : 'Homebrew installer did not finish' };
  },
  async verify(ctx) {
    const ok = ctx.have('brew') || ctx.dryRun;
    return { ok, detail: ok ? 'brew found' : 'brew not found', fix: 'Install from https://brew.sh then re-run.' };
  },
};

const jq = formulaStep({ id: 'jq', title: 'jq (the hooks parse JSON with it)', formula: 'jq', bin: 'jq', profiles: ['base'], sizeMB: 5 });
const git = formulaStep({ id: 'git', title: 'git', formula: 'git', bin: 'git', profiles: ['base'], sizeMB: 60, detectExtra: (ctx) => ctx.have('git') && (ctx.os !== 'macos' || ctx.probe('xcode-select', ['-p']).status === 0 || ctx.brewHas('git')) });

const python = {
  ...formulaStep({ id: 'python3', title: 'Python 3 (transcript search and the git guard)', formula: 'python3', bin: 'python3', profiles: ['base'], sizeMB: 120 }),
  detect: pythonPresent,
  async verify(ctx) {
    const ok = pythonPresent(ctx) || ctx.dryRun;
    return { ok, detail: ok ? 'python3 found' : 'python3 missing', fix: 'brew install python3' };
  },
};

const claudeCli = {
  id: 'claude-cli',
  title: 'Claude Code (the CLI)',
  profiles: ['base'],
  os: ['macos', 'linux'],
  phase: 'auto',
  requires: [],
  needs: ['A Claude plan or API credits to actually use it (see the login step)'],
  accounts: ['claude'],
  sizeMB: 250,
  detect: (ctx) => ctx.have('claude'),
  async install(ctx) {
    if (ctx.os === 'macos' && ctx.have('brew')) {
      const ok = ctx.brew('claude-code', { cask: true });
      return { ok, note: ok ? '' : 'brew install --cask claude-code failed' };
    }
    const r = await ctx.ui.interactive(async () => ctx.run('bash', ['-c', 'curl -fsSL https://claude.ai/install.sh | bash'], { inherit: true }));
    return { ok: r.status === 0, note: r.status === 0 ? '' : 'official installer failed, see https://claude.com/claude-code' };
  },
  async verify(ctx) {
    const ok = ctx.have('claude') || ctx.dryRun;
    return { ok, detail: ok ? 'claude found' : 'claude not on PATH', fix: 'Open a new terminal, or install from https://claude.com/claude-code' };
  },
};

function loggedIn(ctx) {
  const r = ctx.probe('claude', ['auth', 'status', '--json']);
  if (r.status !== 0) return false;
  try { return JSON.parse(r.stdout).loggedIn === true; } catch (_) { return false; }
}

const claudeLogin = {
  id: 'claude-login',
  title: 'Sign in to Claude Code',
  profiles: ['base'],
  os: ['macos', 'linux'],
  phase: 'auth',
  requires: ['claude-cli'],
  needs: ['A browser. You sign in with your Claude account.'],
  accounts: ['claude'],
  sizeMB: 0,
  detect: loggedIn,
  async install(ctx) {
    if (ctx.flags.yes) return { ok: false, skipped: true, note: 'skipped with --yes. Run: claude auth login' };
    const r = await ctx.interactive('claude', ['auth', 'login']);
    return { ok: r.status === 0, note: r.status === 0 ? '' : 'login did not finish. Run: claude auth login' };
  },
  async verify(ctx) {
    const ok = loggedIn(ctx) || ctx.dryRun;
    return { ok, detail: ok ? 'signed in' : 'not signed in', fix: 'claude auth login' };
  },
};

const configFiles = {
  id: 'config-files',
  title: 'Config files (hooks, commands, agents, skills, statusline, settings)',
  profiles: ['base'],
  os: ['macos', 'linux'],
  phase: 'auto',
  requires: [],
  always: true,
  needs: ['No account. Your existing settings are merged, never replaced, and backed up first.'],
  sizeMB: 1,
  detect: () => false,
  async install(ctx) {
    const profiles = [...ctx.profiles, ...(ctx.extra('bypass') ? ['bypass'] : [])];
    const results = installFiles({
      filesDir: ctx.filesDir, claudeDir: ctx.claudeDir, manifest: ctx.manifest,
      profiles, os: ctx.os, mirror: Boolean(ctx.flags.mirror), dryRun: ctx.dryRun,
      log: () => {},
    });
    const changed = results.filter((r) => !['unchanged'].includes(r.kind));
    for (const r of changed) ctx.ui.info(`${r.kind}: ${r.rel}${r.extra ? ` (${r.extra})` : ''}`);
    const missing = results.filter((r) => r.kind === 'missing');
    ctx.results.configChanged = changed.length;
    return { ok: missing.length === 0, note: missing.length ? `${missing.length} shipped files missing from the package` : `${changed.length} changed, ${results.length - changed.length} already current` };
  },
  async verify(ctx) {
    const missing = Object.entries(ctx.manifest.files)
      .filter(([rel, e]) => included(e, new Set([...ctx.profiles]), ctx.os) && !ctx.exists(path.join(ctx.claudeDir, rel)))
      .map(([rel]) => rel);
    const ok = ctx.dryRun || missing.length === 0;
    return { ok, detail: ok ? 'all files present' : `missing: ${missing.slice(0, 3).join(', ')}`, fix: 'npx @antonior/claude-code-setup --config-only' };
  },
};

const transcriptSearch = mcpStep({
  id: 'mcp-transcript-search',
  name: 'transcript-search',
  title: 'transcript-search MCP (recall past conversations, local only)',
  profiles: ['base'],
  requires: ['claude-cli', 'config-files', 'python3'],
  needs: ['No account. Builds a private index on your machine the first time it runs.'],
  build: (ctx) => ({ type: 'stdio', command: 'python3', args: [path.join(ctx.claudeDir, 'transcript-search', 'rag_lite.py'), 'serve'], env: {} }),
});

// Everything the shell block depends on, shared by install and verify.
function shellInputs(ctx) {
  const brewPath = brewShellenvPath(ctx);
  const brewShellenv = brewPath && ctx.profiles.has('base') ? brewPath : null;
  const hasAndroid = ctx.has('android') || Boolean(ctx.prior && (ctx.prior.profiles || []).includes('android'));
  const javaHome = hasAndroid ? (ctx.results.javaHome || null) : null;
  const androidHome = hasAndroid ? (ctx.results.androidHome || ctx.dir(ctx.os === 'macos' ? 'Library/Android/sdk' : 'Android/Sdk')) : null;
  // Re runs add to what is already there: a later "add Trading" must not drop
  // the Android or GitHub lines from an earlier run.
  const profiles = new Set([...ctx.profiles, ...((ctx.prior && ctx.prior.profiles) || [])]);
  // Carry over harmless extras (the cr launcher) but never bypass: only this
  // run's explicit answer can turn the permission prompts off.
  const extras = new Set([...ctx.extras, ...((ctx.prior && ctx.prior.extras) || []).filter((e) => e !== 'bypass')]);
  if (ctx.bypassBlocked) extras.delete('bypass');
  const droppedBypass = Boolean(ctx.prior && (ctx.prior.extras || []).includes('bypass') && !extras.has('bypass'));
  const build = () => buildShellBlock({ brewShellenv, profiles, extras, javaHome, androidHome });
  return { build, droppedBypass };
}

const shellBlock = {
  id: 'shell-block',
  title: 'Shell setup (managed block in your shell rc file)',
  profiles: ['base'],
  os: ['macos', 'linux'],
  phase: 'auto',
  requires: [],
  always: true,
  needs: ['No account. Only text between our markers is ever touched. Your rc file is backed up first.'],
  sizeMB: 0,
  detect: () => false,
  async install(ctx) {
    const { build, droppedBypass } = shellInputs(ctx);
    const wasOn = () => {
      if (!droppedBypass) return;
      ctx.ui.warn('Skipping permission prompts is now off: the alias was removed from your shell config. Pass --bypass to turn it back on.');
      ctx.ui.warn('The "skipDangerousModePermissionPrompt" setting in ~/.claude/settings.json is left as it is. Remove it by hand if you no longer want it.');
    };
    let body = build();
    if (body.trim().length === 0) {
      // Nothing to add, but an older run may have left a block behind: empty it.
      const old = ctx.rcFile ? readText(ctx.rcFile) : null;
      if (!old || !old.includes(SH.start)) return { ok: true, note: 'nothing to add' };
      body = '# Nothing to configure.';
    }
    if (!ctx.rcFile) {
      if (droppedBypass) ctx.ui.warn('Skipping permission prompts was on in an earlier run. Remove the claude alias from your shell config by hand.');
      ctx.ui.warn(`Your shell (${ctx.shell}) is not zsh or bash, so I will not edit its config. Add this yourself:`);
      ctx.ui.say(body.split('\n').map((l) => `    ${l}`).join('\n'));
      return { ok: true, note: 'printed for you to add' };
    }
    const existing = readText(ctx.rcFile);
    // Already set up by hand (as on the machine this came from): adding our block
    // would only duplicate those lines.
    if (existing && !existing.includes(SH.start) && coversLines(existing, body, { ignoreComments: true })) {
      return { ok: true, note: `your ${path.basename(ctx.rcFile)} already has these lines` };
    }
    const next = upsertBlock(existing, body, SH);
    if (existing === next) return { ok: true, note: 'already current' };
    if (ctx.dryRun) return { ok: true, note: `would update ${ctx.rcFile}` };
    const bak = existing === null ? null : backup(ctx.rcFile);
    fs.writeFileSync(ctx.rcFile, next);
    wasOn();
    ctx.results.shellChanged = true;
    return { ok: true, note: `${path.basename(ctx.rcFile)} updated${bak ? `, backup ${path.basename(bak)}` : ''}. Open a new terminal to use it.` };
  },
  async verify(ctx) {
    if (!ctx.rcFile) return { ok: true, detail: 'manual' };
    const text = readText(ctx.rcFile) || '';
    const body = shellInputs(ctx).build();
    const has = text.includes(SH.start);
    const ok = ctx.dryRun || has || coversLines(text, body, { ignoreComments: true });
    return { ok, detail: ok ? (has ? `block present in ${path.basename(ctx.rcFile)}` : `lines already in ${path.basename(ctx.rcFile)}`) : 'block missing', fix: 'npx @antonior/claude-code-setup --only=shell-block' };
  },
};

const crTmux = formulaStep({ id: 'tmux', title: 'tmux (for the cr launcher)', formula: 'tmux', bin: 'tmux', profiles: ['base'], sizeMB: 5 });
crTmux.applies = (ctx) => ctx.extra('cr');

module.exports = [homebrew, jq, git, python, claudeCli, claudeLogin, configFiles, transcriptSearch, crTmux, shellBlock];
