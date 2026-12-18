'use strict';

const { c } = require('./util');

const WIDTH = 62;

// Visible length, ignoring colour escape codes.
const vlen = (s) => s.replace(/\x1b\[[0-9;]*m/g, '').length;

function row(text = '') {
  const pad = Math.max(0, WIDTH - vlen(text));
  const left = Math.floor(pad / 2);
  return `${c.dim('│')}${' '.repeat(left)}${text}${' '.repeat(pad - left)}${c.dim('│')}`;
}

// The closing banner shown at the very end of the wizard.
function footer() {
  const bar = '─'.repeat(WIDTH);
  return [
    '',
    c.dim(`┌${bar}┐`),
    row(),
    row(c.bold('claude-code-setup')),
    row(),
    row(`Made with ${c.red('♥')} in the ${c.bold('UK')} by ${c.bold('Antonio Radosav')}`),
    row(),
    row(c.dim('MIT Licence · free and open source')),
    row(c.dim('github.com/RadosavAntonio/claude-code-setup')),
    row(),
    c.dim(`└${bar}┘`),
    '',
  ].join('\n');
}

module.exports = { footer };
