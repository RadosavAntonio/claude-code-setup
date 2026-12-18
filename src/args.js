'use strict';

const PROFILE_IDS = ['mobile', 'rn', 'ios', 'android', 'video', 'trading'];
const ALL_PROFILES = PROFILE_IDS;

const HELP = `claude-code-setup: guided installer for a Claude Code setup

Usage
  npx @antonior/claude-code-setup [options]

Options
  --profile=<list>   Skip the questions. Comma separated: mobile, rn, ios,
                     android, video, trading. Use "all" for everything or
                     "none" for the basics only.
  --yes, -y          Accept the defaults. Steps that need a login, an API key
                     or your password are skipped and listed at the end.
  --doctor           Check what is installed and working. Changes nothing.
  --dry-run          Show every command that would run. Changes nothing.
  --mirror           Overwrite settings.json and CLAUDE.md with the shipped
                     versions (a backup is kept) instead of merging.
  --bypass           Opt in to skipping Claude Code permission prompts.
  --only=<ids>       Run only these step ids (see --list).
  --list             List profiles and steps, then exit.
  --config-only      Install the config files and nothing else.
  --version, -v      Print the version.
  --help, -h         Print this help.

Environment
  CLAUDE_CODE_SETUP_SKIP=1    Do nothing (also silences the hint printed by npm install).
  CLAUDE_CODE_SETUP_HOME=dir  Use dir instead of your home folder (for testing).

Everything is MIT licensed and free. Claude Code itself needs a Claude plan or
API credits.
`;

function parseArgs(argv) {
  const flags = {
    help: false, version: false, postinstall: false, yes: false, doctor: false,
    dryRun: false, mirror: false, bypass: false, configOnly: false, list: false,
    profile: null, only: null, errors: [],
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const [key, inline] = a.startsWith('--') && a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a, null];
    const value = () => (inline !== null ? inline : argv[++i]);
    switch (key) {
      case '--help': case '-h': flags.help = true; break;
      case '--version': case '-v': flags.version = true; break;
      case '--postinstall': flags.postinstall = true; break;
      case '--yes': case '-y': flags.yes = true; break;
      case '--doctor': flags.doctor = true; break;
      case '--dry-run': flags.dryRun = true; break;
      case '--mirror': flags.mirror = true; break;
      case '--bypass': flags.bypass = true; break;
      case '--config-only': flags.configOnly = true; break;
      case '--list': flags.list = true; break;
      case '--profile': flags.profile = parseProfiles(value(), flags); break;
      case '--only': flags.only = String(value() || '').split(',').map((s) => s.trim()).filter(Boolean); break;
      default: flags.errors.push(`Unknown option: ${a}`);
    }
  }
  return flags;
}

function parseProfiles(raw, flags) {
  const list = String(raw || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (list.includes('all')) return [...ALL_PROFILES];
  if (list.length === 0 || (list.length === 1 && list[0] === 'none')) return [];
  const bad = list.filter((p) => !PROFILE_IDS.includes(p));
  if (bad.length) flags.errors.push(`Unknown profile: ${bad.join(', ')}. Choose from ${PROFILE_IDS.join(', ')}, all or none.`);
  return list.filter((p) => PROFILE_IDS.includes(p));
}

// rn, ios and android all imply the shared mobile layer.
function expandProfiles(list) {
  const set = new Set(list);
  if (['rn', 'ios', 'android'].some((p) => set.has(p))) set.add('mobile');
  return [...set];
}

module.exports = { parseArgs, expandProfiles, HELP, PROFILE_IDS, ALL_PROFILES };
