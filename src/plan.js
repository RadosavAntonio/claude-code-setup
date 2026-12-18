'use strict';

const { ACCOUNTS, accountLine } = require('./accounts');

function safeDetect(step, ctx) {
  if (step.always) return false;
  try { return Boolean(step.detect(ctx)); } catch (_) { return false; }
}

// Work out what is already done and what the rest will cost, before changing
// anything. Pure reading: detect() never writes.
function buildPlan(ctx, steps) {
  const rows = steps.map((step) => ({ step, present: safeDetect(step, ctx) }));
  const todo = rows.filter((r) => !r.present);
  const accounts = new Set(['claude']);
  for (const r of todo) {
    for (const a of r.step.accounts || []) {
      // The Gemini key only matters when cloud audio was chosen.
      if (a === 'gemini' && (ctx.answers || {}).videoBackend !== 'gemini-api') continue;
      accounts.add(a);
    }
  }
  const sizeMB = todo.reduce((n, r) => n + (r.step.sizeMB || 0), 0);
  const sudo = todo.filter((r) => r.step.sudo).map((r) => r.step.title);
  return { rows, todo, accounts: [...accounts], sizeMB, sudo };
}

function formatSize(mb) {
  if (mb >= 1000) return `about ${(mb / 1000).toFixed(mb >= 10000 ? 0 : 1)} GB`;
  return `about ${Math.max(10, Math.round(mb / 10) * 10)} MB`;
}

function describeAccounts(accountIds) {
  return accountIds.map((id) => {
    const a = ACCOUNTS[id];
    return { id, line: accountLine(id), note: a.costNote, how: a.how };
  });
}

module.exports = { buildPlan, formatSize, describeAccounts, safeDetect };
