'use strict';

const path = require('path');
const { readJson, readText } = require('./util');

const RC_FILES = ['.zshrc', '.zprofile', '.zshenv', '.zlogin', '.bashrc', '.bash_profile', '.bash_login', '.bash_aliases', '.profile', '.config/fish/config.fish'];
const FLAG = /--dangerously-skip-permissions|--permission-mode(?:\s+|=)["']?bypassPermissions/;

// True when Claude Code is, or will be, started with permission prompts skipped
// on this machine, whoever set it up. Looks at: the saved choice, settings.json
// (the skip setting or a default mode of bypassPermissions), and any non comment
// line in the usual shell config files (an alias, the cr launcher, anything).
// Live trading must never run next to this.
function bypassActive(ctx) {
  if (ctx.extras.has('bypass')) return true;
  if (ctx.prior && (ctx.prior.extras || []).includes('bypass')) return true;

  const settings = readJson(path.join(ctx.claudeDir, 'settings.json'), {}) || {};
  if (settings.skipDangerousModePermissionPrompt === true) return true;
  if (settings.permissions && settings.permissions.defaultMode === 'bypassPermissions') return true;

  const files = new Set(RC_FILES.map((f) => path.join(ctx.home, f)));
  const zdot = (ctx.env && ctx.env.ZDOTDIR) || process.env.ZDOTDIR;
  if (zdot) ['.zshrc', '.zprofile', '.zshenv', '.zlogin'].forEach((f) => files.add(path.join(zdot, f)));
  if (ctx.rcFile) files.add(ctx.rcFile);
  for (const file of files) {
    const text = readText(file);
    if (!text) continue;
    // Join backslash continued lines, then ignore whole line comments.
    const live = text.replace(/\\\n/g, ' ').split('\n').filter((line) => !/^\s*#/.test(line));
    if (live.some((line) => FLAG.test(line))) return true;
  }
  return false;
}

const HOW_TO_REMOVE = 'Remove --dangerously-skip-permissions from your shell config (the claude alias or the cr launcher), and "skipDangerousModePermissionPrompt" or a defaultMode of "bypassPermissions" from ~/.claude/settings.json, then run this again.';

module.exports = { bypassActive, HOW_TO_REMOVE };
