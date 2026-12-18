'use strict';

const fs = require('fs');
const tty = require('tty');

// Open the controlling terminal directly. npm 7 and later give lifecycle
// scripts no usable stdin or stdout, but /dev/tty still reaches the user when
// one exists (checked on npm 11: opens under a pty, fails with ENXIO without).
function openTty() {
  let fd;
  try {
    fd = fs.openSync('/dev/tty', 'r+');
  } catch (_) {
    return null;
  }
  try {
    const input = new tty.ReadStream(fd);
    const output = new tty.WriteStream(fd);
    return {
      fd,
      input,
      output,
      close() {
        try { input.destroy(); } catch (_) { /* already closed */ }
        try { output.destroy(); } catch (_) { /* already closed */ }
      },
    };
  } catch (_) {
    try { fs.closeSync(fd); } catch (__) { /* nothing to do */ }
    return null;
  }
}

// Prefer the process's own terminal when it is one; otherwise /dev/tty.
function acquireTerminal() {
  if (process.stdin.isTTY && process.stdout.isTTY) {
    return { fd: null, input: process.stdin, output: process.stdout, close() {} };
  }
  return openTty();
}

module.exports = { openTty, acquireTerminal };
