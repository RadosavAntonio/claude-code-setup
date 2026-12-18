---
description: Reset React Native caches. Runs only the safe steps and hands the destructive ones to you.
allowed-tools: Bash(watchman:*), Bash(ls:*), Bash(pwd)
---

Clean React Native build state for the current project.

Run these safe steps yourself, and report each result:

1. Confirm this is a React Native project: check for `package.json` with a `react-native` dependency, and `ios/` or `android/`. If not, stop and say so.
2. Reset watchman: `watchman watch-del-all`.

Do NOT run any deletion yourself. The guard hooks block `rm -rf` on purpose. Instead, print this block for the user to run with the `!` prefix, adjusting paths only if the project layout differs:

```
! rm -rf ios/Pods ios/build ~/Library/Developer/Xcode/DerivedData
! rm -rf android/.gradle android/build android/app/build
! rm -rf $TMPDIR/metro-* $TMPDIR/haste-map-*
! yarn install
! cd ios && pod install
! yarn start --reset-cache
```

If a `!` step is blocked by a guard hook, tell the user to run it in a separate terminal.

Tell the user which of those they probably need, based on the symptom they described. Do not claim anything is clean until they have run the steps.
