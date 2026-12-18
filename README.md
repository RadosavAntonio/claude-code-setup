<h1 align="center">claude-code-setup</h1>

<p align="center">
  <strong>Tell it what you use Claude Code for. It installs and checks everything.</strong><br>
  Mobile engineering, video, trading, or just the basics. Free and open source.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@antonior/claude-code-setup"><img alt="npm" src="https://img.shields.io/npm/v/@antonior/claude-code-setup?color=cb3837&logo=npm"></a>
  <a href="./LICENSE"><img alt="licence" src="https://img.shields.io/npm/l/@antonior/claude-code-setup?color=blue"></a>
  <img alt="platform" src="https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20WSL-black?logo=apple&logoColor=white">
  <img alt="free" src="https://img.shields.io/badge/price-free%20(except%20Claude%20Code)-brightgreen">
  <img alt="dependencies" src="https://img.shields.io/badge/dependencies-0-brightgreen">
</p>

```sh
npx @antonior/claude-code-setup
```

That is the whole install. A short wizard asks what you use Claude Code for, shows you exactly what it will do and which accounts you need, then sets it all up and checks that it works.

> **Everything here is free and open source, except Claude Code itself.** This package, every tool it installs, and every key it asks for have a free option (see [Accounts and cost](#accounts-and-cost)). Claude Code needs a Claude plan (Pro, Max or Ultra) or Console API credits. It is not on the free Claude plan.

---

## Contents

- [What you get](#what-you-get)
- [How it works](#how-it-works)
- [Accounts and cost](#accounts-and-cost)
- [Profiles in detail](#profiles-in-detail)
- [MCP servers](#mcp-servers)
- [Hooks, commands, skills and agents](#hooks-commands-skills-and-agents)
- [Skipping permission prompts (bypass mode)](#skipping-permission-prompts-bypass-mode)
- [What is not copied](#what-is-not-copied)
- [Safety and trust](#safety-and-trust)
- [Command reference](#command-reference)
- [Platforms](#platforms)
- [Troubleshooting](#troubleshooting)
- [Uninstalling](#uninstalling)
- [Development](#development)
- [Licence](#licence)

---

## What you get

Stock Claude Code is powerful but neutral. This turns it into a careful, cost aware engineer with guardrails, and adds the tools for the work you actually do.

**Always installed (Basics)**

- **Safety hooks.** Blocks force push, `git reset --hard`, `rm -rf` and other irreversible commands. Blocks any commit that contains a secret or a real `.env`. Protects `.env` files, lockfiles and `node_modules` from edits.
- **Trustworthy rules.** A global `CLAUDE.md` that forbids faking or weakening tests, suppressing errors, and claiming "done" without checking.
- **Cheap on tokens.** `/caveman` mode keeps full technical accuracy while cutting chatter by about 75%.
- **Memory.** A local search over your own past conversations, so Claude can recall earlier decisions instead of asking you again. Nothing leaves your machine.
- **A useful statusline.** Git branch and state, model, context used, and your 5 hour and 7 day usage.
- **Context that survives compaction.** Branch and changed files are saved before a compact and restored after it.

**Pick what you use Claude Code for**

| Profile | What it adds |
|---|---|
| **Mobile engineering** | GitHub CLI and login, PR and CI commands, code review plugins, Context7 docs lookup. Then per platform: **React Native**, **iOS** (Xcode, simulator, CocoaPods, XcodeBuildMCP) and **Android** (Java, SDK, emulator, Android MCP). |
| **Video** | Claude can watch and transcribe video: ffmpeg, whisper.cpp, yt-dlp and the video MCP. Runs on your machine, no key needed. |
| **Trading** | Market data and paper trading through Alpaca, plus Maverick for screening, technicals, portfolio tracking and backtesting. Paper trading by default. |
| **Everything** | All of the above. |

---

## How it works

```text
1. Your computer      Detects macOS, Linux or WSL, and your shell. You confirm.
2. Use cases          Mobile engineering, Video, Trading, Everything, or none.
3. Follow ups         Platforms, speech model, paper or live trading, extras.
4. Your plan          Accounts to have ready, disk space, steps, what needs your password.
5. Install            Unattended steps first, then the ones that need you (logins, Xcode).
6. Health check       A tick or a cross for every step, with the exact fix for any cross.
```

- **It skips what you already have.** Anything installed shows `already installed` and is left alone. Run it again any time to add a profile; finished steps are skipped.
- **It never throws your setup away.** Your `settings.json` is merged, not replaced. Anything it overwrites is backed up first (`<file>.bak`).
- **It tells you before it asks.** Under every step you see what it needs and whether an account or key is involved.
- **Customise.** Choose `Customise` on the plan screen to approve each step one by one.

### Run it without questions

```sh
npx @antonior/claude-code-setup --profile=mobile,rn,ios --yes   # no questions
npx @antonior/claude-code-setup --profile=all --dry-run          # show every command, change nothing
npx @antonior/claude-code-setup --doctor                         # check what is installed and working
```

With `--yes`, steps that need a login, a key or your password are skipped and listed at the end with the command to run yourself, so nothing ever hangs waiting for you. Run the wizard once without `--yes` on a new machine to get Homebrew and Xcode in place.

### Why `npm install` does not start the wizard

You might expect `npm install @antonior/claude-code-setup` to start the wizard. It deliberately does not. npm's progress spinner redraws the line every fraction of a second, which erases any question printed while it waits for you, so a wizard cannot run inside `npm install`. The wizard runs with `npx`, where it has the terminal to itself.

What `npm install` does depend on your npm version (both were tested):

- **npm 11:** prints a short boxed hint pointing you to `npx @antonior/claude-code-setup`, and installs nothing else.
- **npm 12:** does not run install scripts until you approve them, so you see only npm's own `install-scripts` warning and no hint. Nothing is installed either way. You can approve the script with `npm install-scripts approve @antonior/claude-code-setup`, but there is no need: run `npx @antonior/claude-code-setup`.

If you install globally (`npm i -g @antonior/claude-code-setup`), run `claude-code-setup`.

---

## Accounts and cost

Everything is free except Claude Code. Here is every login or key the wizard can ask for, what it costs, and where to get it.

| You need | For | Cost | Where |
|---|---|---|---|
| **Claude Code access** | everything | **Paid.** A Claude plan (Pro, Max, Ultra) or Console API credits. Not on the free plan. | [Claude Code with your plan](https://support.claude.com/en/articles/11145838-using-claude-code-with-your-claude-subscription) |
| GitHub account | Mobile engineering | Free | [github.com/signup](https://github.com/signup) |
| Apple ID | iOS (Xcode) | Free. The paid Apple Developer Program is only for publishing to the App Store. | [appleid.apple.com](https://appleid.apple.com) |
| Context7 API key | docs lookup, optional | Free plan. Works without a key at default limits. A free key raises them. | [context7.com/dashboard](https://context7.com/dashboard), [plans](https://context7.com/docs/plans-pricing) |
| Alpaca paper keys | Trading | Free. Email signup, simulated money, IEX data only. | [app.alpaca.markets/signup](https://app.alpaca.markets/signup), [docs](https://docs.alpaca.markets/us/docs/paper-trading) |
| Gemini API key | Video, only if you pick cloud audio | Free tier with per project rate limits. The default local backend needs no key. | [Google AI Studio](https://ai.google.dev/gemini-api/docs/api-key), [limits](https://ai.google.dev/gemini-api/docs/rate-limits) |

Free quotas change. The wizard prints the same information, and the linked pages are the authority for current limits.

Everything else the wizard installs (Homebrew, git, jq, Python, `gh`, Xcode, Android SDK, ffmpeg, whisper.cpp, yt-dlp, uv and the rest) is free and needs no account beyond those above.

---

## Profiles in detail

### Basics (always)

`jq`, `git`, Python 3, the Claude Code CLI (and a sign in), the config files below, the `transcript-search` MCP, and a managed block in your shell config. Needs: Homebrew (the wizard runs the official installer if it is missing, and it asks for your password, so this step is skipped with `--yes`), and a Claude account.

### Mobile engineering

Shared layer for any platform you pick:

- `gh` (GitHub CLI) and a browser sign in with a one time code
- Plugins: `commit-commands`, `pr-review-toolkit`, `hookify`, `security-guidance`, `github`
- **Context7** MCP, optional free key
- Hooks and commands: `eslint-fix`, `stop-verify`, `check-dep`, `/check-dep`, `/fix-ci`, `/pr-desc`
- A shell line so the GitHub plugin can use your `gh` login

| Platform | Installs | Account |
|---|---|---|
| **React Native** | Watchman, TypeScript language server, `typescript-lsp` plugin, agents `reviewer`, `test-writer`, `rn-debugger`, command `/rn-clean`. React Native builds need iOS and Android tooling, so the wizard offers both. | none |
| **iOS** (macOS only) | **Xcode** (opens its App Store page and waits), first launch setup (licence and components, three short `sudo` commands shown before they run), iOS Simulator runtime, CocoaPods, **XcodeBuildMCP**, `swift-lsp` and `clangd-lsp` plugins | Apple ID |
| **Android** | Java 17, Android SDK (reuses Android Studio's if you have it), an emulator device, the **Android MCP**, and `JAVA_HOME` and `ANDROID_HOME` in your shell config | none |

### Video

ffmpeg, whisper.cpp, yt-dlp, a settings file, and the **claude-video-vision** MCP. Choose local transcription (free, private, no key) or Google Gemini (cloud, needs a free key). The speech model downloads the first time you use video: about 1.6 GB for `large v3 turbo`, about 3 GB for `large v3`.

> **Tip:** when Claude asks how many FPS, answer `0` to use audio transcription only. It is far cheaper on tokens. Raise it only when you need what is on screen.

### Trading

`uv`, the **Alpaca** MCP (market data and orders) and **Maverick** (stock screening, technical analysis, portfolio and trade journal, backtesting, using free Yahoo Finance data, pinned to release `v1.2.1`).

- **Paper trading is the default.** Orders use simulated money.
- **Live trading** needs a separate screen and you must type an exact sentence to confirm. It is refused while permission prompts are skipped, or if an Alpaca server of unknown mode is already registered.
- Your keys go straight to the `claude` CLI through standard input. They never appear on a command line, in a file we write, or in the saved state.
- This is for research and learning. Nothing here is financial advice.

---

## MCP servers

All seven user level servers are installed by the profile that needs them, plus the GitHub server that comes with the GitHub plugin.

| Server | What it does | Profile | Needs |
|---|---|---|---|
| `transcript-search` | Search your own past Claude Code conversations, locally | Basics | Python 3 |
| `context7` | Current library docs while you code | Mobile | optional free key |
| `XcodeBuildMCP` | Build, test, run and debug iOS and macOS apps without the Xcode UI | iOS | Xcode |
| `android` | Control emulators and devices: screenshots, taps, typing, logcat | Android | Android SDK |
| `claude-video-vision` | Watch and transcribe video | Video | ffmpeg, whisper.cpp |
| `alpaca` | Market data and (paper) trading | Trading | free Alpaca keys |
| `maverick` | Screening, technicals, portfolio, backtesting | Trading | none |
| `github` (via plugin) | GitHub issues, PRs and code search | Mobile | your `gh` login |

**What a package cannot install:** the connectors on your claude.ai account (Gmail, Slack, Docs, market data from FMP, Stack Overflow, Postman and so on) belong to your account, not your computer. Enable the ones you use in claude.ai under Settings, Connectors.

### Third party software

These servers run through `npx` or `uvx` from their publishers. They are not written by this project. The ones from small publishers are pinned to the version that was checked.

| Server | Publisher | Version here |
|---|---|---|
| `android-mcp-server` | [martingeidobler](https://github.com/martingeidobler/android-mcp-server) (MIT) | pinned `1.3.0` |
| `claude-video-vision` | [jordanrendric](https://github.com/jordanrendric/claude-video-vision) | pinned `1.4.0` |
| `xcodebuildmcp` | [getsentry](https://github.com/getsentry/XcodeBuildMCP) | latest |
| `alpaca-mcp-server` | [Alpaca](https://github.com/alpacahq/alpaca-mcp-server) (MIT) | latest |
| `maverick-mcp` | [wshobson](https://github.com/wshobson/maverick-mcp) | cloned at tag `v1.2.1` |
| Context7 | [Upstash](https://github.com/upstash/context7), hosted | remote |

---

## Hooks, commands, skills and agents

Installed into `~/.claude/`. Each belongs to a profile, so you only get what you chose.

**Hooks**

| Hook | Does | Profile |
|---|---|---|
| `destructive-git-guard` | Blocks force push, `reset --hard`, `clean -f`, `branch -D`, `rm -rf`, `--no-verify` | Basics |
| `scan-secrets` | Blocks a commit whose diff contains a secret or a real `.env` | Basics |
| `protect-files` | Blocks edits to `.env`, lockfiles and `node_modules` | Basics |
| `session-context`, `precompact-state` | Git context on start; state kept across compaction | Basics |
| `caveman-activate` | Terse replies from the start of a session | Basics |
| `notify-sound` | Sound on notification and stop (macOS) | Basics |
| `eslint-fix`, `stop-verify` | Auto fix changed files; lint, typecheck and related tests when a turn ends | Mobile |
| `check-dep` | Prompts you to research a dependency before it is added | Mobile |
| video FPS reminder | Asks for an FPS value before video analysis | Video |

**Commands:** `/scan-secrets` (Basics); `/check-dep`, `/fix-ci`, `/pr-desc` (Mobile); `/rn-clean` (React Native).
**Skills:** `/debug`, `/caveman` (with levels), `/mute`, `/unmute` (Basics).
**Agents:** `Explore`, `Plan`, `statusline-setup` (Basics); `reviewer`, `test-writer`, `rn-debugger` (React Native).

---

## Skipping permission prompts (bypass mode)

The wizard asks you about this on its own screen, with the default set to **No**. You can also pass `--bypass`.

Claude Code normally asks before it runs a command or edits a file. Bypass mode starts it with `--dangerously-skip-permissions`, so it stops asking. The wizard adds a shell alias and the `skipDangerousModePermissionPrompt` setting.

| Pros | Cons |
|---|---|
| No interruptions: long tasks run to the end without you | Anything not blocked by a hook is allowed: any command, any file change or deletion |
| Faster, and a good fit for the `cr` launcher and remote sessions | Content Claude reads (a web page, a repository, a file) can try to trick it into running commands, and nothing stops it |
| The safety hooks installed here still run: force push, `reset --hard`, `rm -rf` and secret commits stay blocked | A wrong command does its damage before you see it |
| | Live trading is refused while it is on |

**Our advice:** leave it off unless you work in projects you trust and your work is committed or backed up.

---

## What is not copied

This reproduces a working setup, not a person. Some things are left out on purpose, and a few depend on you.

**Never installed, even with Everything selected**

| Left out | Why |
|---|---|
| The `autoCompactEnabled` and `agentPushNotifEnabled` flags | Personal preferences. Claude Code's defaults stay in place. Set yours with `/config`. |
| Skipping permission prompts | Off unless you say yes on the bypass screen or pass `--bypass`. |
| Conversation history, memory, the transcript search index, project settings | Private. The recall feature builds its index from your own conversations on your own computer. |
| Keys, tokens and logins | You sign in and enter keys yourself. Nothing is stored in a file this package writes. |
| Your own shell config | Only the marked block is added. Your aliases and paths are untouched. |
| Data held by the MCP servers (for example a Maverick portfolio) | It lives on the computer that created it. |

**Installed as defaults you can change**

The model (`sonnet`), advisor model (`opus`), per model effort settings, effort level and the `dark-ansi` theme come with the setup. If you already chose your own, yours are kept. Change any of them with `/config`.

**Depends on you**

- **Claude.ai connectors** (Gmail, Slack, market data and so on) belong to your Claude account. Enable them at claude.ai under Settings, Connectors.
- **Existing settings win.** On a computer that already has a `settings.json`, your values are kept and ours are added around them. Use `--mirror` only if you want the shipped settings to replace yours.
- **Latest versions.** `xcodebuildmcp` and `alpaca-mcp-server` install the latest release. The Android and video servers are pinned to the version that was checked.

After a run, `npx @antonior/claude-code-setup --doctor` gives a tick or a cross for every step, and `claude mcp list` should show the same servers you chose.

---

## Safety and trust

**What it changes**

- Adds files under `~/.claude/` (hooks, commands, agents, skills, statusline).
- Merges into `~/.claude/settings.json`: adds permissions, hooks and plugins. It never removes or overrides anything you already have, and it keeps a plugin you have turned off turned off.
- Adds a marked block to `~/.claude/CLAUDE.md` (your own text stays) and to your shell config (`# >>> claude-code-setup >>>`). Only text between the markers is ever touched. If your `CLAUDE.md` already holds the rules (90% or more of the lines), or your shell config already has the exact lines, nothing is added, so nothing is duplicated.
- Registers MCP servers with the official `claude mcp add-json` command, user scope.
- Installs software through Homebrew and the official installers. It prints any `sudo` command before running it and asks first.
- Saves a small state file, `~/.claude/.claude-code-setup.json`: version, OS, chosen profiles and step results. **No keys, ever.**

**What it never does**

- Never deletes files it does not manage. Never stores or logs a key. Never sends telemetry. Never copies your environment into an MCP config (each server gets an empty `env` unless it needs a specific value).
- Your keys go to `claude mcp add-json` through standard input, so they do not show in the process list. If the Claude CLI refuses standard input (it does inside a Claude Code session), the install of that server **fails closed** and tells you to run the installer in a normal terminal. It never falls back to putting a key on the command line.

**Things worth knowing**

- **Pre approved commands.** The settings allow some commands without a prompt: `git status`, `diff`, `log`, `show`, `branch`, `rev-parse`, `remote -v`, `stash list`, `git add`, `git commit`, `rg`, `jq`, `which`, `file`, read only `gh pr` and `gh run` queries, and per platform `yarn`, `jest`, `tsc`, `pod`, `xcrun`, `xcodebuild`, `adb`. Read them in [`files/settings.json`](./files/settings.json). Anything you want to be asked about, remove from your own `settings.json`.
- **Always denied.** Reading `.env` files (`.env`, `.env.local`, `.env.*.local`, `.env.production*`), `*.pem`, `*.p12` and `*.key` files, and running `sudo *`, `rm -rf *`, `git push --force*` and `git push -f *`. The deny list is a safety net, not a sandbox: it matches command text, so treat it as a guard against mistakes rather than a defence against a determined attacker.
- **Hooks run your project's tools.** `eslint-fix` and `stop-verify` run the `eslint`, `prettier`, `tsc` and `jest` installed in the repository you are working in. Open untrusted repositories with care, as you would before running `npm test` in them.
- **The GitHub plugin needs a token variable.** The shell block exports `GITHUB_PERSONAL_ACCESS_TOKEN` from `gh auth token`, so any process started from that shell can read it.
- **Config you can read.** The installer is plain JavaScript with no dependencies. Every file it installs is in [`files/`](./files), and [`manifest.json`](./manifest.json) says which profile gets which.

---

## Command reference

```text
npx @antonior/claude-code-setup [options]

  --profile=<list>   Skip the questions. mobile, rn, ios, android, video, trading,
                     "all" for everything, or "none" for the basics only.
  --yes, -y          Accept the defaults. Steps that need a login, a key or your password
                     (such as Homebrew and the Xcode setup) are skipped and listed at the end.
  --doctor           Check what is installed and working. Changes nothing.
  --dry-run          Show every command that would run. Changes nothing.
  --mirror           Replace settings.json and CLAUDE.md instead of merging (backup kept).
  --bypass           Opt in to skipping permission prompts.
  --only=<ids>       Run only these steps (see --list).
  --list             List profiles and steps.
  --config-only      Install the config files and nothing else.
  --version, -v      Print the version.
  --help, -h         Print this help.

Environment
  CLAUDE_CODE_SETUP_SKIP=1     Do nothing (also silences the hint printed by npm install).
  CLAUDE_CODE_SETUP_HOME=dir   Use dir instead of your home folder (for testing).
```

Exit code is `0` when everything chosen is working, `1` when something still needs attention, `2` for a bad option.

---

## Platforms

| Platform | Status |
|---|---|
| **macOS** (Apple Silicon and Intel) | The platform this was built on. Full support, including Xcode and iOS. |
| **Linux and WSL** | Best effort. Basics, video, trading and Android are available. iOS and Xcode are not. Uses Homebrew on Linux. |
| **Windows (native)** | Not supported, because the hooks are bash. Use WSL. |

The test suite (96 tests) covers the wizard, the settings merge, every step against a simulated machine, and the safety gates. A real first time install of the larger downloads (Xcode, the Android SDK, whisper models) depends on your network and Apple or Google accounts, so it is the part most worth watching the first time. If something fails, the health check prints the exact command to fix it, and re running skips what is already done. Please [open an issue](https://github.com/RadosavAntonio/claude-code-setup/issues) if you hit one.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `npm install` printed a hint, or only a warning, and nothing started | That is intended. Run `npx @antonior/claude-code-setup`. |
| npm warns about `install-scripts` | npm is asking you to approve install scripts. The script only prints a hint, so you can ignore the warning, or approve it with `npm install-scripts approve @antonior/claude-code-setup`. |
| "needs a terminal to ask you questions" | You are in a non interactive shell. Use `--profile=... --yes`. |
| A step says `blocked: needs X first` | Fix X (the line above it says why), then re run. Finished steps are skipped. |
| An MCP server shows "not connected yet" | Start Claude Code once in any folder and approve the server. |
| The key was refused ("inside a Claude Code session") | Run the installer in a normal terminal, not from inside Claude Code. |
| Changes to your shell are not visible | Open a new terminal. |
| Check everything | `npx @antonior/claude-code-setup --doctor` |

---

## Uninstalling

There is no uninstall command yet, and it never deletes your own files. By hand:

1. Remove the block between `# >>> claude-code-setup >>>` and `# <<< claude-code-setup <<<` in your shell config, and the matching block in `~/.claude/CLAUDE.md`.
2. Delete the hooks, commands, agents and skills you do not want from `~/.claude/` (the list is in [`manifest.json`](./manifest.json)).
3. Remove entries you do not want from `~/.claude/settings.json`. Backups from before any change are next to the original (`settings.json.bak`).
4. `claude mcp remove <name> --scope user` for each MCP server, and `claude plugin uninstall <name>` for plugins.

---

## Development

```sh
git clone https://github.com/RadosavAntonio/claude-code-setup && cd claude-code-setup
npm test                    # 96 tests, no dependencies
npm run check:manifest      # every shipped file is tagged; settings and MCPs covered
npm run check:mcp           # (maintainer) every MCP registered locally is installed by the package
node bin/install.js --dry-run --profile=all
```

- `files/` is a mirror of the maintainer's `~/.claude`, produced by `scripts/sync-from-local.sh`. It never copies history, transcripts, memory, indexes or any other private data.
- `manifest.json` says which profile each file, permission, hook, plugin and MCP server belongs to. `npm run check:manifest` fails when the two drift apart, which is what makes a stale package impossible to publish by accident.
- Each step lives in `src/steps/` as `{ id, profiles, os, requires, detect, install, verify }`. The plan screen, the doctor and `--only` all read the same list.
- Tests use a simulated machine (`test/helpers.js`), so they never touch your home folder or run a real install.

---

## Licence

MIT. See [LICENSE](./LICENSE). Free to use, copy, change and share.

<p align="center">
  <br>
  Made with ❤️ in the UK by <a href="https://github.com/RadosavAntonio"><strong>Antonio Radosav</strong></a><br>
  <sub>MIT Licence · free and open source</sub>
</p>
