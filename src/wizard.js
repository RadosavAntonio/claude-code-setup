'use strict';

const { c } = require('./util');
const { ALL_PROFILES, expandProfiles } = require('./args');
const { OS_LABEL } = require('./detect');
const { describeAccounts, formatSize } = require('./plan');
const { ACCOUNTS } = require('./accounts');

const LIVE_PHRASE = 'I understand orders use real money';

function banner(ui, version) {
  ui.say('');
  ui.say(c.bold(`claude-code-setup ${c.dim(`v${version}`)}`));
  ui.say(c.dim('A guided installer for a careful, cost aware Claude Code setup.'));
  ui.say(c.dim('Free and open source (MIT). Only Claude Code itself needs a Claude plan or API credits.'));
}

// Returns { profiles, extras, answers }. Nothing is installed here.
async function askAnswers(ui, { flags, envInfo, bypassActive = false }) {
  const answers = { videoBackend: 'local', whisperModel: 'auto', alpacaLive: false, maverick: true };
  const extras = new Set();
  if (flags.bypass) extras.add('bypass');

  if (flags.profile) {
    return { profiles: expandProfiles(flags.profile), extras: [...extras], answers };
  }
  if (flags.yes) return { profiles: [], extras: [...extras], answers };

  ui.heading('1. Your computer');
  const label = `${OS_LABEL[envInfo.os] || envInfo.os}${envInfo.wsl ? ' (WSL)' : ''}, ${envInfo.arch}, ${envInfo.shell} shell`;
  if (envInfo.os !== 'macos') {
    ui.warn(`${label}. macOS is what this has been built and tested on. Linux and WSL are supported on a best effort basis, and iOS and Xcode are not available.`);
  } else {
    ui.say(`  Detected: ${label}`);
  }
  if (!(await ui.confirm('Is that right?', true))) {
    ui.say('  Run this on the machine you want to set up, or pass --profile=... to choose by hand.');
    return null;
  }

  ui.heading('2. What will you use Claude Code for?');
  ui.say(c.dim('  The basics are always installed: safety hooks, statusline, terse replies, transcript search.'));
  ui.say(c.dim('  Pick any, none, or everything. You can re run this later to add more.\n'));
  const picked = await ui.multi('Choose your use cases', [
    { value: 'mobile', label: 'Mobile engineering', hint: 'React Native, iOS, Android. GitHub, PR tools, docs lookup.' },
    { value: 'video', label: 'Video', hint: 'Claude watches and transcribes video. Free, runs on your machine.' },
    { value: 'trading', label: 'Trading', hint: 'Market data, screening, backtests, paper trading. Free paper account.' },
    { value: 'all', label: 'Everything', hint: 'All of the above, every platform.' },
  ]);

  if (picked.includes('all')) {
    return finish(ui, { profiles: ALL_PROFILES.filter((p) => p !== 'ios' || envInfo.os === 'macos'), answers, extras, envInfo, askExtras: true, bypassActive });
  }

  const profiles = new Set();
  if (picked.includes('mobile')) {
    ui.heading('Mobile engineering: which platforms?');
    const plat = await ui.multi('Choose at least one', [
      { value: 'rn', label: 'React Native', hint: 'Metro, Jest, TypeScript tooling, review and test agents.', checked: true },
      ...(envInfo.os === 'macos' ? [{ value: 'ios', label: 'iOS native (Swift, Objective C)', hint: 'Installs Xcode (free, needs an Apple ID).' }] : []),
      { value: 'android', label: 'Android native (Kotlin, Java)', hint: 'Installs Java, the Android SDK and an emulator. No account.' },
    ]);
    const chosen = new Set(plat.length ? plat : ['rn']);
    if (chosen.has('rn')) {
      ui.say(c.dim('  React Native builds need the iOS and Android toolchains.'));
      if (envInfo.os === 'macos' && !chosen.has('ios') && (await ui.confirm('Add iOS tooling (Xcode)?', true))) chosen.add('ios');
      if (!chosen.has('android') && (await ui.confirm('Add Android tooling?', true))) chosen.add('android');
    }
    chosen.forEach((p) => profiles.add(p));
    profiles.add('mobile');
  }

  if (picked.includes('video')) {
    profiles.add('video');
    ui.heading('Video: how should speech be transcribed?');
    answers.videoBackend = await ui.select('Backend', [
      { value: 'local', label: 'Local, on your machine', hint: 'Free. No key. Uses whisper.cpp.' },
      { value: 'gemini-api', label: 'Cloud, Google Gemini', hint: 'Needs a Gemini API key (free tier, rate limited).' },
    ], 0);
    if (answers.videoBackend === 'local') {
      answers.whisperModel = await ui.select('Speech model (downloaded the first time you use video)', [
        { value: 'auto', label: 'Automatic', hint: 'Picked for your memory.' },
        { value: 'large-v3-turbo', label: 'large v3 turbo', hint: 'About 1.6 GB. Fast, very good.' },
        { value: 'large-v3', label: 'large v3', hint: 'About 3 GB. Best accuracy.' },
      ], 0);
    }
  }

  if (picked.includes('trading')) {
    profiles.add('trading');
    ui.heading('Trading');
    ui.note('For research and paper trading. Nothing here is financial advice.');
    answers.maverick = await ui.confirm('Include Maverick (screening, technicals, portfolio, backtesting)? Free Yahoo Finance data.', true);
  }

  return finish(ui, { profiles: [...profiles], answers, extras, envInfo, askExtras: true, bypassActive });
}

async function finish(ui, { profiles, answers, extras, envInfo, askExtras, bypassActive }) {
  if (askExtras) {
    ui.heading('Extras (optional, off by default)');
    const picked = await ui.multi('Choose any', [
      { value: 'cr', label: 'cr launcher', hint: 'Type `cr` to open Claude Code in a tmux session named after the folder.' },
    ]);
    picked.forEach((e) => extras.add(e));
    if (!extras.has('bypass') && (await askBypass(ui))) extras.add('bypass');
  }

  if (profiles.includes('trading')) {
    ui.heading('Trading mode');
    ui.say('  Orders are PAPER (simulated money) unless you switch to live trading.');
    if (await ui.confirm('Use LIVE trading with real money instead of paper trading?', false)) {
      if (extras.has('bypass') || bypassActive) {
        ui.warn('Live trading is refused while permission prompts are skipped (chosen now, or already set up on this machine). Staying on paper trading.');
      } else {
        ui.warn(`Type exactly: ${LIVE_PHRASE}`);
        const typed = await ui.ask('Confirm', '');
        if (typed === LIVE_PHRASE) { answers.alpacaLive = true; ui.warn('Live trading selected. Keep prompts on and check every order.'); }
        else ui.say('  Not confirmed. Staying on paper trading.');
      }
    }
  }

  return { profiles: expandProfiles(profiles), extras: [...extras], answers };
}

// Its own screen: this is the one choice that removes a safety net.
async function askBypass(ui) {
  ui.heading('Skip permission prompts? (bypass mode)');
  ui.say('  Claude Code normally asks before it runs a command or edits a file.');
  ui.say('  Bypass mode starts it with --dangerously-skip-permissions, so it stops asking.');
  ui.say('');
  ui.say(`  ${c.green('Pros')}`);
  ui.say('   + No interruptions: long tasks run to the end without you at the keyboard.');
  ui.say('   + Faster, and a good fit for the cr launcher and remote sessions.');
  ui.say('   + The safety hooks installed here still run: they block force push, git reset --hard,');
  ui.say('     rm -rf and commits that contain secrets.');
  ui.say(`  ${c.red('Cons')}`);
  ui.say('   - Anything else is allowed: Claude can run any command and change or delete any file.');
  ui.say('   - A web page, repository or file Claude reads can try to trick it into running');
  ui.say('     commands (prompt injection), and nothing stops it.');
  ui.say('   - A wrong command does its damage before you see it.');
  ui.say('   - Live trading is refused while this is on.');
  ui.say('');
  ui.say(c.dim('  Advice: leave it off unless you work in projects you trust and your work is committed'));
  ui.say(c.dim('  or backed up. You can turn it on later with --bypass.'));
  const pick = await ui.select('Skip permission prompts?', [
    { value: 'no', label: 'No, keep asking me', hint: 'Recommended.' },
    { value: 'yes', label: 'Yes, skip prompts', hint: 'Adds a shell alias and a Claude Code setting.' },
  ], 0);
  if (pick !== 'yes') return false;
  return ui.confirm('Are you sure? Claude will no longer ask before running commands.', false);
}

// Print what will happen, then ask. Returns 'install' | 'customise' | 'cancel'.
async function showPlan(ui, ctx, plan, { profiles }) {
  ui.heading('Your plan');
  const has = (p) => profiles.includes(p);
  const parts = [];
  if (has('mobile')) {
    const plat = [has('rn') && 'React Native', has('ios') && 'iOS', has('android') && 'Android'].filter(Boolean);
    parts.push(`Mobile engineering (${plat.join(', ') || 'shared tools'})`);
  }
  if (has('video')) parts.push('Video');
  if (has('trading')) parts.push(ctx.answers.alpacaLive ? 'Trading (LIVE)' : 'Trading (paper)');
  const names = parts.length ? parts.join(' + ') : 'basics only';
  ui.say(`  You chose: ${c.bold(names)}`);

  ui.heading('Accounts to have ready');
  for (const a of describeAccounts(plan.accounts)) {
    const badge = ACCOUNTS[a.id].cost === 'paid' ? c.yellow('PAID') : ACCOUNTS[a.id].cost === 'free tier' ? c.green('free tier') : c.green('free');
    ui.say(`  ${badge}  ${ACCOUNTS[a.id].name}`);
    ui.say(c.dim(`        ${a.note}`));
    ui.say(c.dim(`        ${a.line.split(': ').slice(-1)[0]}`));
  }

  ui.heading('Steps');
  for (const { step, present } of plan.rows) {
    ui.say(`  ${present ? c.green('✓') : c.cyan('•')} ${step.title}${present ? c.dim('  already installed') : ''}`);
    if (!present) for (const n of step.needs || []) ui.say(c.dim(`      needs: ${n}`));
  }

  ui.say('');
  ui.say(`  Disk: ${formatSize(plan.sizeMB)}   Steps to run: ${plan.todo.length} of ${plan.rows.length}`);
  if (plan.sudo.length) ui.say(`  Your password is needed for: ${plan.sudo.join('; ')}. Each command is shown first.`);
  ui.say(c.dim('  Your existing settings are merged and backed up, never thrown away.'));

  if (ctx.flags.yes) return 'install';
  return ui.select('Go ahead?', [
    { value: 'install', label: 'Install', hint: 'Do everything above.' },
    { value: 'customise', label: 'Customise', hint: 'Choose step by step.' },
    { value: 'cancel', label: 'Cancel', hint: 'Change nothing.' },
  ], 0);
}

async function customise(ui, plan) {
  const skip = new Set();
  for (const { step, present } of plan.rows) {
    if (present) continue;
    ui.say(`\n  ${c.bold(step.title)}`);
    for (const n of step.needs || []) ui.say(c.dim(`    needs: ${n}`));
    if (!(await ui.confirm('Install this?', true))) skip.add(step.id);
  }
  return skip;
}

module.exports = { banner, askAnswers, askBypass, showPlan, customise, LIVE_PHRASE };
