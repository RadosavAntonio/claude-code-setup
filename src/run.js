'use strict';

const { safeDetect } = require('./plan');
const { c } = require('./util');

const BAD = new Set(['failed', 'skipped', 'blocked', 'declined']);

// Run the steps in dependency order. Unattended steps always go before steps
// that need the person (logins, App Store), but a step only runs once what it
// requires has finished, so the two phases interleave where they must.
//   skip: Set of step ids the person turned off in "Customise".
//   only: array of step ids from --only (anything else is left alone).
async function runSteps(ctx, steps, { skip = new Set(), only = null } = {}) {
  const status = {};
  const ids = new Set(steps.map((s) => s.id));
  const remaining = [...steps];
  const ui = ctx.ui;

  const resolved = (id) => !ids.has(id) || id in status || (only && !only.includes(id));
  const ready = (s) => (s.requires || []).every(resolved);

  while (remaining.length) {
    const next = remaining.find((s) => s.phase !== 'auth' && ready(s)) || remaining.find((s) => ready(s));
    if (!next) {
      for (const s of remaining) status[s.id] = { status: 'blocked', note: 'dependency cycle' };
      break;
    }
    remaining.splice(remaining.indexOf(next), 1);
    status[next.id] = await runOne(ctx, next, status, { skip, only });
    ui.say('');
  }
  return status;
}

async function runOne(ctx, step, status, { skip, only }) {
  const ui = ctx.ui;
  if (only && !only.includes(step.id)) return { status: 'skipped', note: 'not in --only' };
  ui.say(`${c.bold('▸')} ${c.bold(step.title)}`);

  if (skip.has(step.id)) { ui.info('skipped by you'); return { status: 'declined', note: 'skipped by you' }; }

  const blocker = (step.requires || []).find((id) => status[id] && BAD.has(status[id].status));
  if (blocker) { ui.warn(`blocked: needs "${blocker}" first`); return { status: 'blocked', note: `needs ${blocker}` }; }

  if (safeDetect(step, ctx)) { ui.ok('already in place'); return { status: 'present' }; }

  let result;
  try {
    result = await step.install(ctx);
  } catch (err) {
    if (err && err.name === 'Abort') throw err;
    result = { ok: false, note: err && err.message ? err.message : String(err) };
  }
  if (result.skipped) { ui.info(result.note || 'skipped'); return { status: 'skipped', note: result.note }; }
  if (!result.ok) { ui.fail(result.note || 'did not finish'); return { status: 'failed', note: result.note }; }

  let v;
  try { v = await step.verify(ctx); } catch (err) { v = { ok: false, detail: err.message }; }
  if (!v.ok && v.optional) { ui.warn(`optional, not ready: ${v.detail}`); return { status: 'skipped', note: v.detail, fix: v.fix }; }
  if (!v.ok) { ui.fail(`installed but not working yet: ${v.detail}`); return { status: 'failed', note: v.detail, fix: v.fix }; }
  ui.ok(ctx.dryRun ? 'dry run, nothing changed' : (result.note ? result.note : v.detail || 'done'));
  return { status: 'ok', note: result.note };
}

function summarise(status) {
  const out = { ok: 0, present: 0, failed: [], skipped: [], blocked: [], declined: [] };
  for (const [id, r] of Object.entries(status)) {
    if (r.status === 'ok') out.ok += 1;
    else if (r.status === 'present') out.present += 1;
    else if (out[r.status]) out[r.status].push(id);
  }
  return out;
}

module.exports = { runSteps, summarise };
