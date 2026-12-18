'use strict';

// Build and merge settings.json.
//
// compose(): take the shipped settings.json and keep only the parts the chosen
//            profiles need, driven by manifest.settings.
// merge():   add that fragment to the user's own settings without removing or
//            overriding anything they already have. Running it twice gives the
//            same result.

const wanted = (rule, selected, os) => {
  if (rule.personal) return false;
  if (rule.os && !rule.os.includes(os)) return false;
  const p = rule.profiles || [];
  return p.includes('base') || p.some((x) => selected.has(x));
};

function compose(shipped, manifest, selectedList, os) {
  const selected = new Set(selectedList);
  const rules = manifest.settings;
  const out = {};
  const unmatched = [];

  for (const [key, value] of Object.entries(shipped)) {
    if (['permissions', 'hooks', 'enabledPlugins'].includes(key)) continue;
    const rule = rules.scalars[key];
    if (!rule) { unmatched.push(`scalar:${key}`); continue; }
    if (wanted(rule, selected, os)) out[key] = value;
  }

  const perms = shipped.permissions || {};
  for (const kind of ['allow', 'deny']) {
    const list = perms[kind] || [];
    const keep = [];
    for (const entry of list) {
      const rule = rules[kind].find((r) => entry.startsWith(r.prefix));
      if (!rule) { unmatched.push(`${kind}:${entry}`); continue; }
      if (wanted(rule, selected, os)) keep.push(entry);
    }
    if (keep.length) {
      out.permissions = out.permissions || {};
      out.permissions[kind] = keep;
    }
  }

  const hooks = {};
  for (const [event, groups] of Object.entries(shipped.hooks || {})) {
    for (const group of groups) {
      const kept = [];
      for (const hook of group.hooks || []) {
        const rule = rules.hooks.find((r) => String(hook.command || '').includes(r.match));
        if (!rule) { unmatched.push(`hook:${event}:${String(hook.command).slice(0, 60)}`); continue; }
        if (wanted(rule, selected, os)) kept.push(hook);
      }
      if (kept.length) {
        hooks[event] = hooks[event] || [];
        hooks[event].push({ ...group, hooks: kept });
      }
    }
  }
  if (Object.keys(hooks).length) out.hooks = hooks;

  const plugins = {};
  for (const [id, value] of Object.entries(shipped.enabledPlugins || {})) {
    const rule = rules.plugins[id];
    if (!rule) { unmatched.push(`plugin:${id}`); continue; }
    if (wanted(rule, selected, os)) plugins[id] = value;
  }
  if (Object.keys(plugins).length) out.enabledPlugins = plugins;

  return { fragment: out, unmatched };
}

const hookKey = (h) => `${h.command}||${h.if || ''}`;

function merge(existing, fragment) {
  const base = existing && typeof existing === 'object' ? JSON.parse(JSON.stringify(existing)) : {};
  const added = [];

  for (const [key, value] of Object.entries(fragment)) {
    if (['permissions', 'hooks', 'enabledPlugins'].includes(key)) continue;
    if (!(key in base)) { base[key] = value; added.push(key); }
  }

  if (fragment.permissions) {
    base.permissions = base.permissions || {};
    for (const kind of ['allow', 'deny']) {
      const have = new Set(base.permissions[kind] || []);
      const add = (fragment.permissions[kind] || []).filter((e) => !have.has(e));
      if (add.length) {
        base.permissions[kind] = [...(base.permissions[kind] || []), ...add];
        added.push(...add.map((e) => `${kind}:${e}`));
      }
    }
  }

  if (fragment.enabledPlugins) {
    base.enabledPlugins = base.enabledPlugins || {};
    for (const [id, value] of Object.entries(fragment.enabledPlugins)) {
      if (!(id in base.enabledPlugins)) { base.enabledPlugins[id] = value; added.push(`plugin:${id}`); }
    }
  }

  if (fragment.hooks) {
    base.hooks = base.hooks || {};
    for (const [event, groups] of Object.entries(fragment.hooks)) {
      base.hooks[event] = base.hooks[event] || [];
      const present = new Set(base.hooks[event].flatMap((g) => (g.hooks || []).map(hookKey)));
      for (const group of groups) {
        const fresh = (group.hooks || []).filter((h) => !present.has(hookKey(h)));
        if (!fresh.length) continue;
        const target = base.hooks[event].find((g) => (g.matcher || '') === (group.matcher || ''));
        if (target) target.hooks.push(...fresh);
        else base.hooks[event].push({ ...group, hooks: fresh });
        fresh.forEach((h) => present.add(hookKey(h)));
        added.push(...fresh.map((h) => `hook:${event}:${String(h.command).split('/').pop().split(' ')[0]}`));
      }
    }
  }

  return { merged: base, added };
}

module.exports = { compose, merge };
