#!/usr/bin/env bash
# SessionStart hook: inject git context, and after a compaction restore the state
# note written by precompact-state.sh. Silent (exit 0, no output) outside a git repo,
# except that a pending compaction note is still restored.
set -uo pipefail

input=$(cat)
source_kind=$(printf '%s' "$input" | jq -r '.source // empty' 2>/dev/null)
sid=$(printf '%s' "$input" | jq -r '.session_id // empty' 2>/dev/null)

state="$HOME/.claude/state/precompact-${sid}.md"
if [ "$source_kind" = "compact" ] && [ -n "$sid" ] && [ -f "$state" ]; then
  printf 'State saved before compaction:\n'
  cat "$state"
  printf '\n'
fi

repo=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
cd "$repo" 2>/dev/null || exit 0

branch=$(git symbolic-ref --short HEAD 2>/dev/null || git rev-parse --short HEAD 2>/dev/null || echo unknown)
status=$(git status --short 2>/dev/null | head -20)
printf 'Git context: repo %s, branch %s.\n' "$repo" "$branch"
if [ -n "$status" ]; then
  printf 'Uncommitted changes (first 20):\n%s\n' "$status"
else
  printf 'Working tree clean.\n'
fi
exit 0
