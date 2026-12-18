'use strict';

const { c } = require('./util');

// Check that everything chosen actually works. Changes nothing.
async function runDoctor(ctx, steps) {
  const ui = ctx.ui;
  const rows = [];
  for (const step of steps) {
    let v;
    try { v = await step.verify(ctx); } catch (err) { v = { ok: false, detail: err.message }; }
    rows.push({ step, v });
  }

  const extra = extraChecks(ctx);
  for (const e of extra) rows.push({ step: { id: e.id, title: e.title }, v: e });

  ui.heading('Health check');
  for (const { step, v } of rows) {
    const mark = v.ok ? c.green('✓') : v.optional ? c.yellow('!') : c.red('✗');
    ui.say(`  ${mark} ${step.title}${v.detail ? c.dim(`  ${v.detail}`) : ''}`);
  }

  const bad = rows.filter((r) => !r.v.ok && !r.v.optional);
  const soft = rows.filter((r) => !r.v.ok && r.v.optional);
  if (bad.length) {
    ui.heading('Still to do');
    for (const { step, v } of bad) ui.say(`  ${c.red('✗')} ${step.title}\n      ${c.dim('fix:')} ${v.fix || 'see the message above'}`);
  }
  if (soft.length) {
    ui.heading('Optional');
    for (const { step, v } of soft) ui.say(`  ${c.yellow('!')} ${step.title}\n      ${c.dim('fix:')} ${v.fix}`);
  }
  return { ok: bad.length === 0, rows, bad, soft };
}

// The GitHub plugin only works when the token variable exists in a fresh
// shell. Check by asking a new interactive shell, and print only "set".
function extraChecks(ctx) {
  const out = [];
  if (ctx.has('mobile') && ctx.shell !== 'other' && ctx.shell !== 'fish') {
    const r = ctx.probe(ctx.shell, ['-ic', 'printf %s "${GITHUB_PERSONAL_ACCESS_TOKEN:+set}"']);
    const ok = ctx.dryRun || /set$/.test(r.stdout.trim());
    out.push({
      id: 'github-token-env', title: 'GITHUB_PERSONAL_ACCESS_TOKEN available in a new shell (GitHub plugin)',
      ok, detail: ok ? 'set' : 'not set', fix: 'Sign in with gh auth login --web, then open a new terminal.',
    });
  }
  return out;
}

module.exports = { runDoctor };
