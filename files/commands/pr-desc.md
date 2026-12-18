---
description: Draft a pull request description from the current branch diff, in British English.
allowed-tools: Bash(git diff:*), Bash(git log:*), Bash(git status:*), Bash(git rev-parse:*), Bash(git merge-base:*), Bash(gh pr view:*), Bash(gh pr diff:*)
---

Write a pull request description for the current branch.

1. Find the base branch: try `gh pr view --json baseRefName`, else `main`, else `master`, else `develop`.
2. Read `git log <base>..HEAD --oneline` and `git diff <base>...HEAD`. Read the changed files where the diff lacks context. Do not describe changes you have not read.
3. Output, ready to paste:

**Summary**: one or two sentences on what changed and why.

**Changes**: short bullet list, grouped by area. Describe behaviour, not file names.

**Testing**: what was actually run. Only list tests or checks you saw run in this session or in the git log. If none, write "Not yet tested" plainly.

**Notes**: risks, follow ups, platform differences between iOS and Android. Omit the section if empty.

Rules:
- British English. No em dashes, en dashes or hyphens between words in prose.
- Do not invent ticket numbers or links.
- Finish with this exact line: 🤖 Generated with [Claude Code](https://claude.com/claude-code)
- Output the text only. Do not create or edit the pull request.
