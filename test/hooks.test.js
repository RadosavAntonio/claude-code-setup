'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { ROOT } = require('./helpers');

const HOOK = path.join(ROOT, 'files/hooks/protect-files.sh');

// Run the shipped hook from a folder that has entries, so any accidental glob
// expansion of "*" would change the result.
function run(file, home) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hook-'));
  ['a', 'b', 'c'].forEach((n) => fs.writeFileSync(path.join(cwd, n), ''));
  const r = spawnSync('bash', [HOOK], { cwd, env: { ...process.env, HOME: home }, input: JSON.stringify({ tool_input: { file_path: file } }), encoding: 'utf8' });
  return r.status;
}

const HOME = '/home/tester';

test('protect-files: blocks secrets, lockfiles and vendored folders', () => {
  assert.equal(run('/work/app/.env', HOME), 2);
  assert.equal(run('/work/app/.env.staging', HOME), 2);
  assert.equal(run('/work/app/yarn.lock', HOME), 2);
  assert.equal(run('/work/app/node_modules/x/index.js', HOME), 2);
  assert.equal(run('/work/app/.env.example', HOME), 0);
  assert.equal(run('/work/app/src/App.tsx', HOME), 0);
});

test('protect-files: ~/.claude is exempt, but ".." and "*" cannot borrow the exemption', () => {
  assert.equal(run(`${HOME}/.claude/hooks/x.sh`, HOME), 0);
  assert.equal(run(`${HOME}/.claude/../project/.env`, HOME), 2);
  assert.equal(run(`${HOME}/.claude/hooks/../../project/.env.local`, HOME), 2);
  assert.equal(run(`${HOME}/.claude/*/../../project/.env`, HOME), 2);
});
