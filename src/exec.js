'use strict';

const { spawnSync } = require('child_process');
const { shq } = require('./util');

const BREW_DIRS = ['/opt/homebrew/bin', '/opt/homebrew/sbin', '/usr/local/bin', '/home/linuxbrew/.linuxbrew/bin'];

// Child processes must behave as if started from a normal terminal, not from
// inside an npm lifecycle script. Drop npm's variables so a nested npm or npx
// does not think it is part of the outer install.
function cleanEnv(base) {
  const env = {};
  for (const [k, v] of Object.entries(base)) {
    if (/^npm_/i.test(k) || k === 'INIT_CWD') continue;
    env[k] = v;
  }
  const have = (env.PATH || '').split(':');
  env.PATH = [...BREW_DIRS.filter((d) => !have.includes(d)), ...have].join(':');
  return env;
}

// Two verbs, deliberately separate:
//   probe: read only. Always executes, even in --dry-run.
//   run:   changes the machine. In --dry-run it is logged, never executed.
// `ttyFd` lets interactive children (claude auth login, gh auth login, sudo)
// talk to the real terminal even when this process was started by npm with
// piped stdio.
function createRunner({ dryRun = false, ttyFd = null, baseEnv = process.env, onDry = () => {} } = {}) {
  const env = cleanEnv(baseEnv);
  const stdioFor = (inherit) => (inherit ? (ttyFd !== null ? [ttyFd, ttyFd, ttyFd] : 'inherit') : 'pipe');

  function exec(cmd, args, opts = {}) {
    const r = spawnSync(cmd, args, {
      encoding: 'utf8',
      env: { ...env, ...(opts.env || {}) },
      cwd: opts.cwd,
      input: opts.input,
      timeout: opts.timeout || 0,
      stdio: stdioFor(opts.inherit),
    });
    return {
      status: r.status === null ? 1 : r.status,
      stdout: r.stdout || '',
      stderr: r.stderr || (r.error ? String(r.error.message) : ''),
    };
  }

  const runner = {
    env,
    probe: (cmd, args = [], opts = {}) => exec(cmd, args, opts),
    run(cmd, args = [], opts = {}) {
      if (dryRun) {
        onDry([cmd, ...args].join(' '));
        return { status: 0, stdout: '', stderr: '', dry: true };
      }
      return exec(cmd, args, opts);
    },
    sh(script, opts = {}) {
      return runner.run('bash', ['-lc', script], opts);
    },
    probeSh(script, opts = {}) {
      return exec('bash', ['-lc', script], opts);
    },
    have(cmd) {
      return exec('bash', ['-lc', `command -v ${shq(cmd)}`]).status === 0;
    },
  };
  return runner;
}

// Test double. `handler(kind, cmd, args)` may return a partial result.
function createFake(handler = () => undefined) {
  const calls = [];
  const answer = (kind, cmd, args, opts) => {
    calls.push({ kind, cmd, args, opts });
    const r = handler(kind, cmd, args, opts) || {};
    return { status: 0, stdout: '', stderr: '', ...r };
  };
  const fake = {
    calls,
    env: { PATH: '/usr/bin' },
    probe: (cmd, args = [], opts) => answer('probe', cmd, args, opts),
    run: (cmd, args = [], opts) => answer('run', cmd, args, opts),
    sh: (script, opts) => answer('run', 'bash', ['-lc', script], opts),
    probeSh: (script, opts) => answer('probe', 'bash', ['-lc', script], opts),
    have(cmd) {
      const r = answer('have', cmd, [], {});
      return r.status === 0;
    },
    ran: () => calls.filter((c) => c.kind === 'run').map((c) => [c.cmd, ...c.args].join(' ')),
  };
  return fake;
}

module.exports = { createRunner, createFake, cleanEnv };
