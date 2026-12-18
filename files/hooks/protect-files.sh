#!/usr/bin/env bash
# PreToolUse(Write|Edit) hook: block edits to secrets, lockfiles and vendored dirs.
# Exit 2 blocks unconditionally, same mechanism as destructive-git-guard.sh.
# Only Write/Edit are matched. Bash is untouched, so `yarn install` and `pod install`
# can still regenerate lockfiles. Anything under ~/.claude is always allowed.
set -uo pipefail

input=$(cat)
f=$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty' 2>/dev/null)
[ -z "$f" ] && exit 0

# Resolve "." and ".." segments first, so ~/.claude/../project/.env cannot
# borrow the ~/.claude exemption. Purely textual, no filesystem access.
normalise() {
  local IFS=/ part out=() p
  set -f # no glob expansion while splitting: a "*" in a path must stay a "*"
  for part in $1; do
    case "$part" in
      ''|.) ;;
      ..) [ "${#out[@]}" -gt 0 ] && unset 'out[${#out[@]}-1]' ;;
      *) out+=("$part") ;;
    esac
  done
  p="/${out[*]-}"
  printf '%s' "$p"
}
f=$(normalise "$f")

case "$f" in
  "$HOME"/.claude/*) exit 0 ;;
esac

base=$(basename "$f")
reason=""

case "$base" in
  .env.example|.env.sample|.env.template|.env.defaults) ;;
  .env|.env.*) reason="environment file may hold secrets" ;;
  yarn.lock|package-lock.json|pnpm-lock.yaml|Podfile.lock|Gemfile.lock) reason="lockfile, regenerate it with the package manager instead" ;;
esac

case "$f" in
  */node_modules/*|*/Pods/*) reason="vendored dependency directory, edits are lost on reinstall" ;;
esac

if [ -n "$reason" ]; then
  printf 'BLOCKED: %s (%s).\nAsk the user before editing this file. If they confirm, they can make the change themselves.\n' "$f" "$reason" >&2
  exit 2
fi
exit 0
