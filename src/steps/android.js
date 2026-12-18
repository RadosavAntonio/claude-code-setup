'use strict';

const path = require('path');
const { formulaStep, mcpStep } = require('./helpers');
const { shq } = require('../util');

// Verified publisher: npm user martingeidobler, repo github.com/martingeidobler/android-mcp-server, MIT.
const ANDROID_MCP_VERSION = '1.3.0';
const API_LEVEL = 35;
const AVD_NAME = `Pixel_API_${API_LEVEL}`;

function sdkCandidates(ctx) {
  const env = ctx.runner.env || {};
  return [
    env.ANDROID_HOME,
    env.ANDROID_SDK_ROOT,
    ctx.dir('Library', 'Android', 'sdk'),
    ctx.dir('Android', 'Sdk'),
  ].filter(Boolean);
}

function findSdk(ctx) {
  return sdkCandidates(ctx).find((d) => ctx.exists(path.join(d, 'platform-tools', 'adb'))) || null;
}

function defaultSdk(ctx) {
  return ctx.dir(ctx.os === 'macos' ? 'Library/Android/sdk' : 'Android/Sdk');
}

function rememberSdk(ctx) {
  const found = findSdk(ctx);
  ctx.results.androidHome = found || defaultSdk(ctx);
  return found;
}

const jdk = {
  ...formulaStep({ id: 'jdk', title: 'Java 17 (Android builds need it)', formula: 'openjdk@17', profiles: ['android'], sizeMB: 300 }),
  detect(ctx) {
    const has = ctx.brewHas('openjdk@17');
    if (has) ctx.results.javaHome = ctx.probe('brew', ['--prefix', 'openjdk@17']).stdout.trim() || null;
    return has;
  },
  async install(ctx) {
    const ok = ctx.brew('openjdk@17');
    if (ok) ctx.results.javaHome = ctx.probe('brew', ['--prefix', 'openjdk@17']).stdout.trim() || null;
    return { ok, note: ok ? '' : 'brew install openjdk@17 failed' };
  },
};

const androidSdk = {
  id: 'android-sdk',
  title: 'Android SDK (platform tools, emulator, build tools)',
  profiles: ['android'],
  os: ['macos', 'linux'],
  phase: 'auto',
  requires: ['homebrew', 'jdk'],
  needs: ['No account. A few GB. Skipped if you already have the SDK (for example from Android Studio).'],
  sizeMB: 4000,
  detect: (ctx) => Boolean(rememberSdk(ctx)),
  async install(ctx) {
    const root = defaultSdk(ctx);
    if (!ctx.have('sdkmanager') && !ctx.brew('android-commandlinetools', { cask: true })) {
      return { ok: false, note: 'brew install --cask android-commandlinetools failed' };
    }
    const javaHome = ctx.results.javaHome;
    const env = javaHome ? { JAVA_HOME: javaHome } : {};
    const sdk = `--sdk_root=${shq(root)}`;
    const lic = ctx.run('bash', ['-lc', `yes | sdkmanager ${sdk} --licenses >/dev/null`], { env });
    const pkgs = ['platform-tools', 'emulator', `platforms;android-${API_LEVEL}`, `build-tools;${API_LEVEL}.0.0`];
    const r = ctx.run('bash', ['-lc', `sdkmanager ${sdk} ${pkgs.map(shq).join(' ')}`], { env, inherit: true });
    ctx.results.androidHome = root;
    return { ok: lic.status === 0 && r.status === 0, note: r.status === 0 ? '' : 'sdkmanager failed. Install Android Studio instead, then re-run.' };
  },
  async verify(ctx) {
    const found = rememberSdk(ctx);
    const ok = ctx.dryRun || Boolean(found);
    return { ok, detail: ok ? `SDK at ${found || 'dry run'}` : 'Android SDK not found', fix: 'Install Android Studio, or brew install --cask android-commandlinetools' };
  },
};

const hasAvd = (ctx) => {
  const r = ctx.probe('bash', ['-lc', 'avdmanager list avd 2>/dev/null | grep -c "Name:"']);
  return Number(r.stdout.trim() || 0) > 0 || ctx.exists(ctx.dir('.android', 'avd'));
};

const avd = {
  id: 'android-avd',
  title: `Android emulator device (${AVD_NAME})`,
  profiles: ['android'],
  os: ['macos', 'linux'],
  phase: 'auto',
  requires: ['android-sdk'],
  needs: ['No account. About 1.5 GB for the system image. Best effort: a failure here does not stop anything else.'],
  sizeMB: 1500,
  detect: hasAvd,
  async install(ctx) {
    const abi = ctx.arch === 'arm64' ? 'arm64-v8a' : 'x86_64';
    const image = `system-images;android-${API_LEVEL};google_apis;${abi}`;
    const env = ctx.results.javaHome ? { JAVA_HOME: ctx.results.javaHome } : {};
    const sdk = `--sdk_root=${shq(ctx.results.androidHome || defaultSdk(ctx))}`;
    const a = ctx.run('bash', ['-lc', `sdkmanager ${sdk} ${shq(image)}`], { env, inherit: true });
    if (a.status !== 0) return { ok: false, skipped: true, note: 'system image download failed. Create a device in Android Studio instead.' };
    const b = ctx.run('bash', ['-lc', `echo no | avdmanager create avd -n ${shq(AVD_NAME)} -k ${shq(image)} -d pixel_7 --force`], { env });
    return b.status === 0 ? { ok: true } : { ok: false, skipped: true, note: 'avdmanager failed. Create a device in Android Studio instead.' };
  },
  async verify(ctx) {
    const ok = ctx.dryRun || hasAvd(ctx);
    return { ok, detail: ok ? 'device available' : 'no emulator device', fix: 'Create one in Android Studio, Device Manager.', optional: true };
  },
};

const mcpAndroid = mcpStep({
  id: 'mcp-android',
  name: 'android',
  title: 'Android MCP (control emulators and devices: screenshots, taps, logcat)',
  profiles: ['android'],
  requires: ['claude-cli', 'android-sdk'],
  needs: ['Needs the Android SDK and Node (npx). No account.'],
  build(ctx) {
    const root = ctx.results.androidHome || defaultSdk(ctx);
    const usual = [ctx.dir('Library', 'Android', 'sdk'), ctx.dir('Android', 'Sdk')];
    return { type: 'stdio', command: 'npx', args: ['-y', `android-mcp-server@${ANDROID_MCP_VERSION}`], env: usual.includes(root) ? {} : { ANDROID_HOME: root } };
  },
});

module.exports = [jdk, androidSdk, avd, mcpAndroid];
