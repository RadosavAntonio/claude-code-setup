'use strict';

const ALL = [
  ...require('./base'),
  ...require('./mobile'),
  ...require('./ios'),
  ...require('./android'),
  ...require('./video'),
  ...require('./trading'),
];

const matchesProfile = (step, profiles) => {
  const p = step.profiles || [];
  return p.includes('base') || p.some((x) => profiles.has(x));
};

// Steps that apply to this OS and the chosen profiles, in dependency order.
function stepsFor(ctx) {
  const chosen = ALL.filter((s) => matchesProfile(s, ctx.profiles)
    && (s.os || ['macos', 'linux']).includes(ctx.os)
    && (!s.applies || s.applies(ctx)));
  return order(chosen);
}

// Stable topological order: a step always comes after what it requires.
function order(steps) {
  const done = new Set();
  const out = [];
  const visit = (s, trail = []) => {
    if (done.has(s.id)) return;
    if (trail.includes(s.id)) throw new Error(`Step cycle: ${[...trail, s.id].join(' > ')}`);
    for (const r of s.requires || []) {
      const dep = steps.find((x) => x.id === r);
      if (dep) visit(dep, [...trail, s.id]);
    }
    done.add(s.id);
    out.push(s);
  };
  steps.forEach((s) => visit(s));
  return out;
}

module.exports = { ALL, stepsFor, order };
