'use strict';

const { formulaStep, mcpStep } = require('./helpers');
const { included } = require('../files');

const gh = formulaStep({ id: 'gh', title: 'GitHub CLI (/fix-ci, /pr-desc and the GitHub plugin use it)', formula: 'gh', bin: 'gh', profiles: ['mobile'], sizeMB: 40 });

const ghLoggedIn = (ctx) => ctx.probe('gh', ['auth', 'status']).status === 0;

const ghLogin = {
  id: 'gh-login',
  title: 'Sign in to GitHub',
  profiles: ['mobile'],
  os: ['macos', 'linux'],
  phase: 'auth',
  requires: ['gh'],
  needs: ['A browser. gh shows a one time code to paste on github.com.'],
  accounts: ['github'],
  sizeMB: 0,
  detect: ghLoggedIn,
  async install(ctx) {
    if (ctx.flags.yes) return { ok: false, skipped: true, note: 'skipped with --yes. Run: gh auth login --web' };
    const r = await ctx.interactive('gh', ['auth', 'login', '--web', '--git-protocol', 'https']);
    return { ok: r.status === 0, note: r.status === 0 ? '' : 'login did not finish. Run: gh auth login --web' };
  },
  async verify(ctx) {
    const ok = ghLoggedIn(ctx) || ctx.dryRun;
    return { ok, detail: ok ? 'signed in' : 'not signed in', fix: 'gh auth login --web' };
  },
};

function wantedPlugins(ctx) {
  return Object.entries(ctx.manifest.settings.plugins)
    .filter(([, rule]) => included(rule, ctx.profiles, ctx.os))
    .map(([id]) => id);
}

function installedPlugins(ctx) {
  const r = ctx.probe('claude', ['plugin', 'list', '--json']);
  if (r.status !== 0) return new Set();
  try { return new Set(JSON.parse(r.stdout).map((p) => p.id)); } catch (_) { return new Set(); }
}

const plugins = {
  id: 'plugins',
  title: 'Claude Code plugins (commit, PR review, hookify, security guidance, GitHub, language servers)',
  profiles: ['mobile'],
  os: ['macos', 'linux'],
  phase: 'auto',
  requires: ['claude-cli'],
  needs: ['No account for most. The GitHub plugin uses your gh login (set up in the shell step).'],
  sizeMB: 30,
  detect: (ctx) => wantedPlugins(ctx).every((id) => installedPlugins(ctx).has(id)),
  async install(ctx) {
    const market = ctx.probe('claude', ['plugin', 'marketplace', 'list']);
    if (!/claude-plugins-official/.test(market.stdout)) {
      ctx.run('claude', ['plugin', 'marketplace', 'add', 'anthropics/claude-plugins-official']);
    }
    const have = installedPlugins(ctx);
    const failed = [];
    for (const id of wantedPlugins(ctx)) {
      if (have.has(id)) continue;
      const r = ctx.run('claude', ['plugin', 'install', id, '--scope', 'user']);
      if (r.status !== 0) failed.push(id.split('@')[0]);
    }
    return { ok: failed.length === 0, note: failed.length ? `failed: ${failed.join(', ')}` : '' };
  },
  async verify(ctx) {
    if (ctx.dryRun) return { ok: true, detail: 'dry run' };
    const have = installedPlugins(ctx);
    const missing = wantedPlugins(ctx).filter((id) => !have.has(id));
    return { ok: missing.length === 0, detail: missing.length ? `missing: ${missing.map((m) => m.split('@')[0]).join(', ')}` : `${wantedPlugins(ctx).length} installed`, fix: `claude plugin install ${missing[0] || '<plugin>'} --scope user` };
  },
};

const context7 = mcpStep({
  id: 'mcp-context7',
  name: 'context7',
  title: 'Context7 MCP (current library docs while you code)',
  profiles: ['mobile'],
  phase: 'auth',
  requires: ['claude-cli'],
  accounts: ['context7'],
  needs: ['Optional free API key. It works without one at lower limits.'],
  async build(ctx) {
    const config = { type: 'http', url: 'https://mcp.context7.com/mcp' };
    if (ctx.flags.yes || ctx.dryRun) return config;
    ctx.ui.note('Context7 works without a key. A free key raises the limits.');
    const key = await ctx.ui.secret('Context7 API key');
    if (key) config.headers = { Authorization: `Bearer ${key}` };
    return config;
  },
});

const tsLsp = {
  id: 'ts-language-server',
  title: 'TypeScript language server (for the typescript-lsp plugin)',
  profiles: ['rn'],
  os: ['macos', 'linux'],
  phase: 'auto',
  requires: ['homebrew'],
  needs: ['No account.'],
  sizeMB: 80,
  detect: (ctx) => ctx.have('typescript-language-server') && ctx.have('tsc'),
  async install(ctx) {
    const a = ctx.have('typescript-language-server') || ctx.brew('typescript-language-server');
    const b = ctx.have('tsc') || ctx.brew('typescript');
    return { ok: a && b, note: a && b ? '' : 'brew install typescript-language-server typescript failed' };
  },
  async verify(ctx) {
    const ok = ctx.dryRun || (ctx.have('typescript-language-server') && ctx.have('tsc'));
    return { ok, detail: ok ? 'installed' : 'missing', fix: 'brew install typescript-language-server typescript' };
  },
};

const watchman = formulaStep({ id: 'watchman', title: 'Watchman (Metro file watching for React Native)', formula: 'watchman', bin: 'watchman', profiles: ['rn'], sizeMB: 60 });

module.exports = [gh, ghLogin, plugins, context7, tsLsp, watchman];
