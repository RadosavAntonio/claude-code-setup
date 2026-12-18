'use strict';

const fs = require('fs');
const path = require('path');

function detectEnv({ platform = process.platform, arch = process.arch, env = process.env, home, readProcVersion } = {}) {
  let os = 'unsupported';
  if (platform === 'darwin') os = 'macos';
  else if (platform === 'linux') os = 'linux';
  else if (platform === 'win32') os = 'windows';

  let wsl = false;
  if (os === 'linux') {
    const v = readProcVersion ? readProcVersion() : safeRead('/proc/version');
    wsl = /microsoft/i.test(v || '');
  }

  const shellPath = env.SHELL || '';
  const shell = shellPath.endsWith('zsh') ? 'zsh' : shellPath.endsWith('bash') ? 'bash' : shellPath.endsWith('fish') ? 'fish' : 'other';
  let rcFile = null;
  if (shell === 'zsh') rcFile = path.join(home, '.zshrc');
  else if (shell === 'bash') rcFile = path.join(home, os === 'macos' ? '.bash_profile' : '.bashrc');

  return { os, arch, wsl, shell, rcFile };
}

function safeRead(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch (_) { return ''; }
}

const OS_LABEL = { macos: 'macOS', linux: 'Linux', windows: 'Windows' };

module.exports = { detectEnv, OS_LABEL };
