# A Tailwind Palette Change Stays Stale in Metro's Shared Cache

**Date**: 2026-12-01
**Category**: build
**Key files**: `tailwind.config.js`, `adafin/design/tailwind-colors.json`, `babel.config.js`

## Detail

NativeWind 2 compiles `className` into styles inside its Babel plugin, so a
component's compiled colours live in Metro's transform cache. That cache's key
is the file's content and the transform options, not `tailwind.config.js`: a
palette change leaves every unchanged component with its old colours until the
cache is cleared (`expo start --clear`).

The cache sits in the OS temp folder (`metro-cache`) and is shared by every
Metro on the machine. With a second Metro running from another worktree on the
old config, that Metro writes its transforms back under the same keys, and a
`--clear`ed Metro on the new config picks some of them up. The new palette then
shows on some files and not others: in M7, `app/_layout.tsx` (edited, so a new
key) took the new theme while `ListItem` (unchanged) kept `#171717`, though a
bundle fetched with `curl` had the new value.

Start the Metro that carries the palette change with its own temp folder
(`TEMP=<dir> TMP=<dir> bunx expo start --clear ...` on Windows, `TMPDIR` on
macOS), or stop the other Metro first.

## Symptom pattern

After a Tailwind colour change, sampled pixels show the old value on screens
built from unchanged components, while edited files show the new one.
