#!/usr/bin/env node
'use strict';

const { main } = require('../src/cli');

// process.exit, not a return: an open terminal handle must never keep an npm
// install or the shell waiting.
main(process.argv.slice(2))
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(err && err.message ? err.message : err);
    process.exit(process.argv.includes('--postinstall') ? 0 : 1);
  });
