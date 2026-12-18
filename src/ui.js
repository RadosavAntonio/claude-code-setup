'use strict';

const readline = require('readline');
const { Writable } = require('stream');
const { c } = require('./util');

class Abort extends Error {
  constructor() { super('aborted'); this.name = 'Abort'; }
}

// Line based prompts over any input and output stream. The same code drives a
// real terminal, /dev/tty during npm postinstall, and scripted streams in tests.
// When the input ends, every prompt falls back to its default instead of hanging.
class UI {
  constructor({ input, output, quiet = false }) {
    this.input = input;
    this.output = output;
    this.quiet = quiet;
    this.muted = false;
    this.queue = [];
    this.waiters = [];
    this.closed = false;
    this.aborted = false;

    const proxy = new Writable({
      write: (chunk, _enc, cb) => {
        if (!this.muted) output.write(chunk);
        cb();
      },
    });
    this.rl = readline.createInterface({ input, output: proxy, terminal: Boolean(input.isTTY) });
    this.rl.on('line', (line) => {
      const w = this.waiters.shift();
      if (w) w(line); else this.queue.push(line);
    });
    this.rl.on('close', () => {
      this.closed = true;
      for (const w of this.waiters.splice(0)) w(null);
    });
    this.rl.on('SIGINT', () => {
      this.aborted = true;
      for (const w of this.waiters.splice(0)) w(Abort);
      this.rl.close();
    });
  }

  close() { this.rl.close(); }

  // readline puts a real terminal into raw mode. Interactive children (claude
  // auth login, gh auth login, sudo, the Homebrew installer) need it cooked,
  // so wrap every such spawn in suspend() and resume().
  suspend() {
    if (this.closed) return;
    this.rl.pause();
    if (this.input && this.input.isTTY && typeof this.input.setRawMode === 'function') this.input.setRawMode(false);
  }

  resume() {
    if (this.closed) return;
    if (this.input && this.input.isTTY && typeof this.input.setRawMode === 'function') this.input.setRawMode(true);
    this.rl.resume();
  }

  async interactive(fn) {
    this.suspend();
    try { return await fn(); } finally { this.resume(); }
  }

  write(s = '') { if (!this.quiet) this.output.write(s); }
  say(s = '') { this.write(`${s}\n`); }
  heading(s) { this.say(`\n${c.bold(s)}`); }
  ok(s) { this.say(`${c.green('✓')} ${s}`); }
  warn(s) { this.say(`${c.yellow('!')} ${s}`); }
  fail(s) { this.say(`${c.red('✗')} ${s}`); }
  info(s) { this.say(`${c.dim('·')} ${s}`); }
  note(s) { this.say(c.dim(`  ${s}`)); }

  async readLine(prompt, { mask = false } = {}) {
    if (this.aborted) throw new Abort();
    if (this.closed && this.queue.length === 0) return null;
    // A closed interface cannot prompt (ERR_USE_AFTER_CLOSE), but lines that
    // arrived before it closed are still in the queue and must be served.
    if (!this.closed) {
      this.rl.setPrompt(prompt);
      this.rl.prompt();
    } else if (!this.quiet) {
      this.output.write(prompt);
    }
    if (mask) this.muted = true;
    const line = this.queue.length
      ? this.queue.shift()
      : await new Promise((resolve) => this.waiters.push(resolve));
    this.muted = false;
    if (mask && !this.quiet) this.output.write('\n');
    if (line === Abort) throw new Abort();
    return line;
  }

  async ask(question, def = '') {
    const hint = def ? c.dim(` (${def})`) : '';
    const line = await this.readLine(`${c.cyan('?')} ${question}${hint} `);
    if (line === null || line.trim() === '') return def;
    return line.trim();
  }

  async confirm(question, def = true) {
    const tag = def ? 'Y/n' : 'y/N';
    for (let i = 0; i < 3; i += 1) {
      const line = await this.readLine(`${c.cyan('?')} ${question} ${c.dim(`[${tag}]`)} `);
      if (line === null || line.trim() === '') return def;
      if (/^y(es)?$/i.test(line.trim())) return true;
      if (/^n(o)?$/i.test(line.trim())) return false;
      this.warn('Please answer y or n.');
    }
    return def;
  }

  // options: [{ value, label, hint }]. Returns the chosen value.
  async select(question, options, defIndex = 0) {
    this.say(`${c.cyan('?')} ${question}`);
    options.forEach((o, i) => {
      const mark = i === defIndex ? c.green('›') : ' ';
      this.say(`  ${mark} ${i + 1}) ${o.label}${o.hint ? c.dim(`  ${o.hint}`) : ''}`);
    });
    for (let i = 0; i < 3; i += 1) {
      const line = await this.readLine(c.dim(`  Choose 1 to ${options.length} [${defIndex + 1}]: `));
      if (line === null || line.trim() === '') return options[defIndex].value;
      const n = Number(line.trim());
      if (Number.isInteger(n) && n >= 1 && n <= options.length) return options[n - 1].value;
      this.warn(`Enter a number from 1 to ${options.length}.`);
    }
    return options[defIndex].value;
  }

  // options: [{ value, label, hint, checked }]. Returns an array of values.
  // Input: numbers separated by commas or spaces, "all", "none", or Enter to
  // keep the ticked defaults.
  async multi(question, options) {
    this.say(`${c.cyan('?')} ${question}`);
    options.forEach((o, i) => {
      const box = o.checked ? c.green('[x]') : '[ ]';
      this.say(`  ${box} ${i + 1}) ${o.label}${o.hint ? c.dim(`  ${o.hint}`) : ''}`);
    });
    const defaults = options.filter((o) => o.checked).map((o) => o.value);
    for (let i = 0; i < 3; i += 1) {
      const line = await this.readLine(c.dim('  Numbers separated by commas, "all", "none", or Enter for the ticked ones: '));
      if (line === null || line.trim() === '') return defaults;
      const t = line.trim().toLowerCase();
      if (t === 'all') return options.map((o) => o.value);
      if (t === 'none') return [];
      const nums = t.split(/[\s,]+/).filter(Boolean).map(Number);
      if (nums.every((n) => Number.isInteger(n) && n >= 1 && n <= options.length)) {
        return [...new Set(nums)].map((n) => options[n - 1].value);
      }
      this.warn(`Use numbers from 1 to ${options.length}, "all" or "none".`);
    }
    return defaults;
  }

  // Input is not echoed. Returns '' when skipped.
  async secret(question) {
    const line = await this.readLine(`${c.cyan('?')} ${question} ${c.dim('(input hidden, Enter to skip)')} `, { mask: true });
    return line === null ? '' : line.trim();
  }

  async pause(message = 'Press Enter to continue') {
    await this.readLine(c.dim(`  ${message} `));
  }
}

module.exports = { UI, Abort };
