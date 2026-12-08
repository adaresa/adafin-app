# Vendored packages

Dependencies kept in the repo as tarballs, so `bun install` fetches nothing from GitHub. Each holds the package's
upstream files unmodified; any change of ours lives in `patches/` and applies through `patchedDependencies` in
`package.json`.

| File | Package | Source | Licence |
| --- | --- | --- | --- |
| `react-native-track-player-d371784.tgz` | react-native-track-player 4.1.1 | [lovegaoshi/react-native-track-player](https://github.com/lovegaoshi/react-native-track-player) at commit `d371784` | Apache-2.0 (`LICENSE` inside the archive) |

## react-native-track-player

The archive is the packed subset of GitHub's tarball for commit `d371784`: only the files `bun pm pack` would
publish under the package's own `files` field (`src`, `ios`, `android/src`, `android/build.gradle`,
`android/proguard-rules.txt`, the podspec, `specs`, plus `package.json`, `README.md` and `LICENSE`). The full
tarball is about 27 MB, almost all of it the fork's docs and example app. Each kept file is byte for byte the
upstream one, with its original mode and timestamp.

Its patch is keyed `react-native-track-player@./vendor/react-native-track-player-d371784.tgz` in
`patchedDependencies`: bun matches a tarball dependency by its path, not its version.

To regenerate it, or move to another commit:

1. Download the commit's tarball from `https://api.github.com/repos/lovegaoshi/react-native-track-player/tarball/<commit>`
   into an empty folder and extract it.
2. In the extracted folder, run `bun pm pack --dry-run --ignore-scripts` to list the files it would publish.
3. Write a tarball holding exactly those files, read from the downloaded archive, under a top folder `package/`.
   Sort the entries by path and gzip with no timestamp, so the same commit always gives the same bytes.
4. Replace the file here (renaming it and both keys in `package.json` for a new commit), then run
   `bun add react-native-track-player@file:./vendor/<file>.tgz`. A plain `bun install` keeps the old integrity in
   `bun.lock` and installs bun's cached copy of the old archive.
5. Check that the patch still applies (no "no longer applies" warning), then run `bun run licenses`.
