'use strict';

const fs = require('fs');
const path = require('path');

const SECRET_NAME = /key|secret|token|password|authorization/i;

function hasSecret(config) {
  if (config.headers && Object.keys(config.headers).length) return true;
  return Object.keys(config.env || {}).some((k) => SECRET_NAME.test(k));
}

function redact(config) {
  const out = JSON.parse(JSON.stringify(config));
  for (const k of Object.keys(out.headers || {})) out.headers[k] = '<hidden>';
  for (const k of Object.keys(out.env || {})) if (SECRET_NAME.test(k)) out.env[k] = '<hidden>';
  return out;
}

// Everything a step needs, in one object. Steps never touch process, fs paths
// or child_process directly, so tests can swap the runner and the home folder.
function buildCtx({ home, claudeDir, filesDir, manifest, runner, ui, envInfo, profiles, extras, flags, version, answers = {} }) {
  const profileSet = new Set(['base', ...profiles]);
  const extraSet = new Set(extras);

  const ctx = {
    home, claudeDir, filesDir, manifest, runner, ui, flags, version,
    os: envInfo.os,
    arch: envInfo.arch,
    wsl: envInfo.wsl,
    shell: envInfo.shell,
    rcFile: envInfo.rcFile,
    profiles: profileSet,
    extras: extraSet,
    dryRun: Boolean(flags.dryRun),
    results: {},
    answers,

    has: (p) => profileSet.has(p),
    extra: (e) => extraSet.has(e),

    have: (bin) => runner.have(bin),
    probe: (cmd, args = [], opts) => runner.probe(cmd, args, opts),
    run: (cmd, args = [], opts) => runner.run(cmd, args, opts),
    exists: (p) => fs.existsSync(p),

    // brew install <formula> (or --cask). Streams brew's own progress.
    brew(formula, { cask = false } = {}) {
      if (!runner.have('brew')) return false;
      const args = ['install', ...(cask ? ['--cask'] : []), formula];
      return runner.run('brew', args, { inherit: true }).status === 0;
    },
    brewHas(formula, { cask = false } = {}) {
      if (!runner.have('brew')) return false;
      return runner.probe('brew', ['list', ...(cask ? ['--cask'] : ['--formula']), formula]).status === 0;
    },

    // MCP servers through the official CLI, user scope. Env is always passed
    // explicitly by the caller, never copied from this process.
    mcpHas: (name) => runner.probe('claude', ['mcp', 'get', name]).status === 0,
    mcpStatus(name) {
      const r = runner.probe('claude', ['mcp', 'get', name]);
      if (r.status !== 0) return { exists: false, connected: false };
      return { exists: true, connected: /✔ Connected/.test(r.stdout) };
    },
    // Configs that carry a key or token go in through stdin, so the secret never
    // appears in the process list. Fails closed: if the CLI refuses stdin (it
    // does inside a Claude Code session) the key is NOT put on the command line.
    mcpAdd(name, config) {
      const secret = hasSecret(config);
      if (!secret) {
        const r = runner.run('claude', ['mcp', 'add-json', name, JSON.stringify(config), '--scope', 'user']);
        return { ok: r.status === 0, error: (r.stderr || '').trim() };
      }
      if (flags.dryRun) ui.say(`  would register ${name}: ${JSON.stringify(redact(config))}`);
      const r = runner.run('claude', ['mcp', 'add-json', name, '-', '--scope', 'user'], { input: JSON.stringify(config) });
      const text = `${r.stdout || ''}${r.stderr || ''}`;
      if (/inside a Claude Code session/i.test(text)) {
        return { ok: false, error: 'The Claude CLI will not take a key from inside a Claude Code session. Run this installer in a normal terminal.' };
      }
      return { ok: r.status === 0, error: (r.stderr || '').trim() };
    },

    // Run something that needs the real terminal (logins, sudo, installers).
    async interactive(cmd, args = []) {
      return ui.interactive(async () => runner.run(cmd, args, { inherit: true }));
    },

    // Print the exact command, ask, then run it. A declined sudo is a skip.
    async sudo(args, reason) {
      ui.say(`  ${reason}`);
      ui.say(`  Will run: sudo ${args.join(' ')}`);
      if (flags.yes) { ui.warn('Skipped: needs your password. Run it yourself, or re-run without --yes.'); return false; }
      if (!(await ui.confirm('Run it now?', true))) return false;
      const r = await ui.interactive(async () => runner.run('sudo', args, { inherit: true }));
      return r.status === 0;
    },

    openUrl(url) {
      ui.say(`  ${url}`);
      const opener = ctx.os === 'macos' ? 'open' : 'xdg-open';
      if (runner.have(opener)) runner.run(opener, [url]);
    },

    dir: (...p) => path.join(home, ...p),
  };
  return ctx;
}

module.exports = { buildCtx };
