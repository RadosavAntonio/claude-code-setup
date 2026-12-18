#!/usr/bin/env bash
# PreCompact hook: write a small state note (branch, changed files) keyed by session id.
# session-context.sh restores it on the SessionStart that follows compaction.
# Never blocks compaction: always exits 0.
set -uo pipefail

input=$(cat)
sid=$(printf '%s' "$input" | jq -r '.session_id // empty' 2>/dev/null)
[ -z "$sid" ] && exit 0

mkdir -p "$HOME/.claude/state" 2>/dev/null || exit 0
out="$HOME/.claude/state/precompact-${sid}.md"

{
  printf 'Saved at: %s\n' "$(date '+%Y-%m-%d %H:%M')"
  printf 'Working directory: %s\n' "$(printf '%s' "$input" | jq -r '.cwd // empty' 2>/dev/null)"
  if repo=$(git rev-parse --show-toplevel 2>/dev/null); then
    printf 'Repo: %s\nBranch: %s\n' "$repo" "$(git symbolic-ref --short HEAD 2>/dev/null || echo detached)"
    printf 'Changed files:\n'
    git status --short 2>/dev/null | head -40
  fi
} > "$out" 2>/dev/null

# Drop notes older than 7 days
find "$HOME/.claude/state" -name 'precompact-*.md' -mtime +7 -delete 2>/dev/null
exit 0
