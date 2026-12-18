'use strict';

// The text we manage inside the user's shell rc file. Pure function: easy to
// test, and nothing here ever contains a secret.
function buildShellBlock({ brewShellenv = null, profiles, extras, javaHome = null, androidHome = null }) {
  const has = (p) => profiles.has(p);
  const out = [];

  if (brewShellenv) {
    out.push('# Homebrew', `eval "$(${brewShellenv} shellenv)"`, '');
  }

  if (has('mobile')) {
    out.push(
      '# GitHub plugin token, taken from your gh login (nothing is stored in a file)',
      'export GITHUB_PERSONAL_ACCESS_TOKEN="$(gh auth token 2>/dev/null)"',
      '',
    );
  }

  if (has('android')) {
    out.push('# Android');
    if (javaHome) out.push(`export JAVA_HOME="${javaHome}"`);
    out.push(`export ANDROID_HOME="${androidHome}"`);
    out.push('export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"', '');
  }

  const flag = extras.has('bypass') ? ' --dangerously-skip-permissions' : '';

  if (extras.has('bypass')) {
    out.push(
      '# Start Claude Code with permission prompts skipped (you opted in)',
      'alias claude="claude --dangerously-skip-permissions"',
      '',
    );
  }

  if (extras.has('cr')) {
    out.push(
      '# cr: open Claude Code in a tmux session named after the current folder',
      'cr() {',
      '  local session="${1:-$(basename "$PWD")}"',
      '  session="${session//[^A-Za-z0-9_-]/_}"   # letters, digits, _ and - only: safe inside the send-keys string',
      '  if tmux has-session -t "$session" 2>/dev/null; then',
      '    tmux attach-session -t "$session"',
      '  else',
      '    tmux new-session -s "$session" -d -c "$PWD"',
      `    tmux send-keys -t "$session" "claude${flag} --remote-control '$session'" Enter`,
      '    tmux attach-session -t "$session"',
      '  fi',
      '}',
      '',
    );
  }

  return out.join('\n').replace(/\n+$/, '\n');
}

module.exports = { buildShellBlock };
