'use strict';

const path = require('path');
const { formulaStep, mcpStep } = require('./helpers');
const { accountLine } = require('../accounts');
const { bypassActive, HOW_TO_REMOVE } = require('../bypass');

const MAVERICK_REPO = 'https://github.com/wshobson/maverick-mcp.git';
const MAVERICK_TAG = 'v1.2.1';

const uv = formulaStep({ id: 'uv', title: 'uv (runs the Python based trading servers)', formula: 'uv', bin: 'uv', profiles: ['trading'], sizeMB: 40 });

const alpaca = mcpStep({
  id: 'mcp-alpaca',
  name: 'alpaca',
  title: 'Alpaca MCP (market data and paper trading)',
  profiles: ['trading'],
  phase: 'auth',
  requires: ['claude-cli', 'uv'],
  accounts: ['alpaca'],
  needs: ['A free Alpaca paper account and its API key and secret.'],
  async build(ctx) {
    const live = Boolean((ctx.answers || {}).alpacaLive);
    if (ctx.dryRun) {
      return { type: 'stdio', command: 'uvx', args: ['alpaca-mcp-server'], env: { ALPACA_API_KEY: '(asked for when you run it)', ALPACA_SECRET_KEY: '(asked for)', ALPACA_PAPER_TRADE: live ? 'false' : 'true' } };
    }
    if (ctx.flags.yes) return null;
    ctx.ui.say(`  ${accountLine('alpaca')}`);
    ctx.ui.note('Sign up, switch to the Paper Trading account, generate keys in the API section. The secret is shown once.');
    const key = await ctx.ui.secret('Alpaca API key ID');
    if (!key) return null;
    const secret = await ctx.ui.secret('Alpaca API secret');
    if (!secret) return null;
    return {
      type: 'stdio', command: 'uvx', args: ['alpaca-mcp-server'],
      env: { ALPACA_API_KEY: key, ALPACA_SECRET_KEY: secret, ALPACA_PAPER_TRADE: live ? 'false' : 'true' },
    };
  },
});

// 'live' | 'paper' | 'unknown' | null (not registered). Reads only the mode flag from the
// registered server, never anything else, and never prints it.
function alpacaMode(ctx) {
  if (!ctx.have('claude')) {
    // Nothing can be registered through a CLI that is not there, unless a config
    // already exists from an earlier install: then we cannot tell, so say so.
    return ctx.exists(path.join(ctx.home, '.claude.json')) ? 'unknown' : null;
  }
  const r = ctx.probe('claude', ['mcp', 'get', 'alpaca']);
  if (r.status !== 0) {
    // Only the CLI's own "no such server" answer means not registered. Any other
    // failure is unknown, and unknown is treated as possibly live.
    return /No MCP server named/i.test(`${r.stdout}${r.stderr}`) ? null : 'unknown';
  }
  const m = /ALPACA_PAPER_TRADE=(\S+)/.exec(r.stdout);
  if (!m) return 'unknown';
  const v = m[1].toLowerCase();
  if (v === 'true') return 'paper';
  if (v === 'false') return 'live';
  return 'unknown';
}

// Anything that is not a confirmed paper setup counts as live for safety.
const mayBeLive = (mode) => mode === 'live' || mode === 'unknown';

const wantedMode = (ctx) => ((ctx.answers || {}).alpacaLive ? 'live' : 'paper');

alpaca.detect = (ctx) => {
  const m = alpacaMode(ctx);
  return m !== null && m === wantedMode(ctx);
};

const registerAlpaca = alpaca.install;
alpaca.install = async (ctx) => {
  // The gate lives here, not only in the wizard, so --only and Customise cannot skip it.
  if (wantedMode(ctx) === 'live' && bypassActive(ctx)) {
    return { ok: false, skipped: true, note: `Live trading is refused while permission prompts are skipped. ${HOW_TO_REMOVE}` };
  }
  const have = alpacaMode(ctx);
  if (have !== null) {
    const note = `Alpaca is registered in ${have} mode. To switch to ${wantedMode(ctx)}: claude mcp remove alpaca --scope user, then re run.`;
    if (ctx.flags.yes || ctx.dryRun) return { ok: false, skipped: true, note };
    if (!(await ctx.ui.confirm(`Alpaca is registered in ${have} mode. Replace it with ${wantedMode(ctx)} mode? You will enter the keys again.`, false))) return { ok: false, skipped: true, note };
    ctx.run('claude', ['mcp', 'remove', 'alpaca', '--scope', 'user']);
  }
  return registerAlpaca(ctx);
};

const mavericDir = (ctx) => path.join(ctx.home, 'mcp-servers', 'maverick-mcp');

const maverick = {
  id: 'mcp-maverick',
  title: 'Maverick MCP (stock screening, technicals, portfolio and backtesting)',
  profiles: ['trading'],
  os: ['macos', 'linux'],
  phase: 'auto',
  requires: ['claude-cli', 'uv', 'git'],
  mcp: 'maverick',
  applies: (ctx) => (ctx.answers || {}).maverick !== false,
  needs: ['No account or API key. Uses free Yahoo Finance data.'],
  sizeMB: 700,
  detect: (ctx) => ctx.mcpHas('maverick'),
  async install(ctx) {
    const dir = mavericDir(ctx);
    if (!ctx.exists(dir)) {
      const c = ctx.run('git', ['clone', '--depth', '1', '--branch', MAVERICK_TAG, MAVERICK_REPO, dir], { inherit: true });
      if (c.status !== 0) return { ok: false, note: `git clone ${MAVERICK_REPO} failed` };
    }
    const s = ctx.run('uv', ['sync', '--extra', 'backtesting'], { cwd: dir, inherit: true });
    if (s.status !== 0) return { ok: false, note: 'uv sync failed in ' + dir };
    const r = ctx.mcpAdd('maverick', {
      type: 'stdio', command: 'uv',
      args: ['run', '--directory', dir, '--python', '3.12', 'maverick-mcp', '--transport', 'stdio'],
      env: { DATABASE_URL: `sqlite:///${dir}/maverick.db` },
    });
    return { ok: r.ok, note: r.ok ? `installed ${MAVERICK_TAG} in ${dir}` : r.error };
  },
  async verify(ctx) {
    if (ctx.dryRun) return { ok: true, detail: 'dry run' };
    const s = ctx.mcpStatus('maverick');
    return { ok: s.exists, detail: s.exists ? (s.connected ? 'connected' : 'registered') : 'not registered', fix: 'npx @antonior/claude-code-setup --only=mcp-maverick' };
  },
};

module.exports = [uv, alpaca, maverick];
module.exports.alpacaMode = alpacaMode;
module.exports.mayBeLive = mayBeLive;
