'use strict';

const { formulaStep, mcpStep } = require('./helpers');

const XCODE_APP_STORE = 'macappstore://apps.apple.com/app/xcode/id497799835';
const XCODE_DEV_DIR = '/Applications/Xcode.app/Contents/Developer';

const xcodePresent = (ctx) => ctx.probe('xcodebuild', ['-version']).status === 0;

const xcode = {
  id: 'xcode',
  title: 'Xcode (needed to build and run iOS apps)',
  profiles: ['ios'],
  os: ['macos'],
  phase: 'auth',
  requires: [],
  needs: ['Your Apple ID to sign in to the App Store', 'A very large download, so plan for a while'],
  accounts: ['apple'],
  sizeMB: 12000,
  detect: xcodePresent,
  async install(ctx) {
    ctx.ui.say('  Xcode comes from the Mac App Store. Opening its page now.');
    if (ctx.flags.yes) return { ok: false, skipped: true, note: `skipped with --yes. Install Xcode, then re-run. ${XCODE_APP_STORE}` };
    ctx.openUrl(XCODE_APP_STORE);
    for (let i = 0; i < 3; i += 1) {
      await ctx.ui.pause('Press Enter once Xcode has finished installing (Ctrl+C to stop and re-run later)');
      if (xcodePresent(ctx)) return { ok: true };
      ctx.ui.warn('Xcode is not ready yet. If it is still downloading, wait and press Enter again.');
    }
    return { ok: false, note: 'Xcode not detected. Install it from the App Store, then re-run this tool.' };
  },
  async verify(ctx) {
    const ok = xcodePresent(ctx) || ctx.dryRun;
    return { ok, detail: ok ? 'xcodebuild works' : 'Xcode missing', fix: `Install Xcode from the App Store: ${XCODE_APP_STORE}` };
  },
};

const firstLaunchDone = (ctx) => ctx.probe('xcodebuild', ['-checkFirstLaunchStatus']).status === 0;
const selectedXcode = (ctx) => /Xcode.*\.app/.test(ctx.probe('xcode-select', ['-p']).stdout);

const xcodeSetup = {
  id: 'xcode-setup',
  title: 'Xcode first launch setup (licence and components)',
  profiles: ['ios'],
  os: ['macos'],
  phase: 'auth',
  requires: ['xcode'],
  needs: ['Your computer password (three short sudo commands, each shown before it runs)'],
  sizeMB: 1500,
  sudo: true,
  detect: (ctx) => selectedXcode(ctx) && firstLaunchDone(ctx),
  async install(ctx) {
    let ok = true;
    if (!selectedXcode(ctx)) ok = (await ctx.sudo(['xcode-select', '-s', XCODE_DEV_DIR], 'Point the command line tools at Xcode.')) && ok;
    ok = (await ctx.sudo(['xcodebuild', '-license', 'accept'], 'Accept the Xcode licence.')) && ok;
    ok = (await ctx.sudo(['xcodebuild', '-runFirstLaunch'], 'Install the extra components Xcode needs.')) && ok;
    return { ok, note: ok ? '' : 'some commands were skipped. Run them yourself, then re-run this tool.' };
  },
  async verify(ctx) {
    const ok = ctx.dryRun || (selectedXcode(ctx) && firstLaunchDone(ctx));
    return { ok, detail: ok ? 'ready' : 'first launch not finished', fix: `sudo xcode-select -s ${XCODE_DEV_DIR} && sudo xcodebuild -license accept && sudo xcodebuild -runFirstLaunch` };
  },
};

const hasIosRuntime = (ctx) => /iOS \d/.test(ctx.probe('xcrun', ['simctl', 'list', 'runtimes']).stdout);

const iosRuntime = {
  id: 'ios-runtime',
  title: 'iOS Simulator runtime',
  profiles: ['ios'],
  os: ['macos'],
  phase: 'auto',
  requires: ['xcode-setup'],
  needs: ['No account. Several GB.'],
  sizeMB: 8000,
  detect: hasIosRuntime,
  async install(ctx) {
    const r = ctx.run('xcodebuild', ['-downloadPlatform', 'iOS'], { inherit: true });
    return { ok: r.status === 0, note: r.status === 0 ? '' : 'xcodebuild -downloadPlatform iOS failed. Open Xcode, Settings, Components.' };
  },
  async verify(ctx) {
    const ok = ctx.dryRun || hasIosRuntime(ctx);
    return { ok, detail: ok ? 'runtime installed' : 'no iOS runtime', fix: 'xcodebuild -downloadPlatform iOS' };
  },
};

const cocoapods = formulaStep({ id: 'cocoapods', title: 'CocoaPods (iOS dependencies)', formula: 'cocoapods', bin: 'pod', profiles: ['ios'], os: ['macos'], sizeMB: 100 });

const xcodebuildMcp = mcpStep({
  id: 'mcp-xcodebuild',
  name: 'XcodeBuildMCP',
  title: 'XcodeBuildMCP (build, test and debug from Claude, no Xcode UI)',
  profiles: ['ios'],
  os: ['macos'],
  requires: ['claude-cli', 'xcode'],
  needs: ['Needs Xcode and Node (npx). No account.'],
  build: () => ({ type: 'stdio', command: 'npx', args: ['-y', 'xcodebuildmcp@latest', 'mcp'], env: {} }),
});

// Language servers ship inside Xcode. Nothing to install, but worth checking.
const iosLsp = {
  id: 'ios-language-servers',
  title: 'clangd and sourcekit-lsp (for the swift-lsp and clangd-lsp plugins)',
  profiles: ['ios'],
  os: ['macos'],
  phase: 'auto',
  requires: ['xcode'],
  needs: ['Included with Xcode.'],
  sizeMB: 0,
  detect: (ctx) => ctx.probe('xcrun', ['--find', 'clangd']).status === 0 && ctx.probe('xcrun', ['--find', 'sourcekit-lsp']).status === 0,
  async install() { return { ok: false, note: 'Not found. Finish the Xcode steps, then re-run.' }; },
  async verify(ctx) {
    const ok = ctx.dryRun || (ctx.probe('xcrun', ['--find', 'clangd']).status === 0 && ctx.probe('xcrun', ['--find', 'sourcekit-lsp']).status === 0);
    return { ok, detail: ok ? 'found in Xcode' : 'not found', fix: 'Finish the Xcode steps.' };
  },
};

module.exports = [xcode, xcodeSetup, iosRuntime, cocoapods, xcodebuildMcp, iosLsp];
