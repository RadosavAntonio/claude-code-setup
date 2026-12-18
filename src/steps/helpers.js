'use strict';

// Step contract (every file in this folder exports an array of these):
//   id        stable name, used by --only and the state file
//   title     one line shown in the plan
//   profiles  ['base'] or any of mobile rn ios android video trading
//   os        platforms it applies to (default macos and linux)
//   phase     'auto' runs unattended first, 'auth' needs the human and runs last
//   requires  step ids that must have succeeded
//   needs     plain language list shown under the question
//   accounts  keys of accounts.js shown under the question
//   sizeMB    rough disk cost for the shopping list
//   mcp       MCP server name this step registers (checked against manifest.mcp)
//   always    run even when already present (config files, shell block)
//   detect(ctx)   true when already done, so the step is skipped
//   install(ctx)  does the work, resolves { ok, note }
//   verify(ctx)   resolves { ok, detail, fix }

const DEFAULT_OS = ['macos', 'linux'];

function formulaStep({ id, title, formula, bin, profiles, os = DEFAULT_OS, needs = [], sizeMB = 50, requires = ['homebrew'], cask = false, detectExtra, phase = 'auto' }) {
  const present = (ctx) => (detectExtra ? detectExtra(ctx) : (bin ? ctx.have(bin) : false)) || ctx.brewHas(formula, { cask });
  return {
    id, title, profiles, os, phase, requires, needs, sizeMB,
    detect: present,
    async install(ctx) {
      const ok = ctx.brew(formula, { cask });
      return { ok, note: ok ? '' : `brew install ${cask ? '--cask ' : ''}${formula} failed` };
    },
    async verify(ctx) {
      const ok = present(ctx) || ctx.dryRun;
      return { ok, detail: ok ? formula : `${formula} not found`, fix: `brew install ${cask ? '--cask ' : ''}${formula}` };
    },
  };
}

// Register an MCP server (idempotent: skipped when it already exists).
function mcpStep({ id, name, title, profiles, os = DEFAULT_OS, requires = ['claude-cli'], needs = [], accounts = [], phase = 'auto', sizeMB = 0, build, fix }) {
  return {
    id, title, profiles, os, phase, requires, needs, accounts, sizeMB, mcp: name,
    detect: (ctx) => ctx.mcpHas(name),
    async install(ctx) {
      const built = await build(ctx);
      if (!built) return { ok: false, skipped: true, note: 'skipped, nothing to register' };
      const r = ctx.mcpAdd(name, built);
      return { ok: r.ok, note: r.ok ? '' : r.error || 'claude mcp add-json failed' };
    },
    async verify(ctx) {
      if (ctx.dryRun) return { ok: true, detail: 'dry run' };
      const s = ctx.mcpStatus(name);
      if (!s.exists) return { ok: false, detail: 'not registered', fix: fix || `claude mcp add-json ${name} '<json>' --scope user` };
      return { ok: s.connected, detail: s.connected ? 'connected' : 'registered, not connected yet (start Claude Code once)', fix: 'Start Claude Code in any folder and approve the server.' };
    },
  };
}

module.exports = { formulaStep, mcpStep };
