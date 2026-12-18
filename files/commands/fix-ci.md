---
description: Fetch the failing CI log for the current branch and trace the root cause before fixing.
allowed-tools: Bash(gh run list:*), Bash(gh run view:*), Bash(gh pr checks:*), Bash(gh pr view:*), Bash(git status:*), Bash(git log:*), Bash(git diff:*), Bash(git rev-parse:*)
---

Diagnose and fix the failing CI run for the current branch.

1. Check `gh` works: `gh auth status`. If it is not signed in, stop and tell the user to run `! gh auth login`.
2. Find the failure: `gh pr checks` for the open pull request, else `gh run list --branch <current branch> --limit 5`.
3. Read the failed job log: `gh run view <run id> --log-failed`. Quote the exact error.
4. Trace the root cause. Do not guess. Read the files the log points to, and compare against `git diff` for this branch. Decide whether the failure comes from this branch or is flaky or pre existing, and say how you know.
5. Fix the cause in the code. Never skip, weaken or delete a test, and never add `eslint-disable` or `@ts-ignore` to get green.
6. Reproduce locally with the same command CI ran (for example `yarn jest`, `yarn tsc --noEmit`, `yarn lint`) and show the real output.
7. Do not commit or push. Report what you changed and what you verified.
