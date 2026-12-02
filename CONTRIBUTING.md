# Contributing to Adafin

Adafin is a one-person project in early development, so there is no formal process yet.
Issues and pull requests are welcome; for anything larger than a fix, open an issue first so
we can agree on it before you write the code.

Security problems go privately to the address in [SECURITY.md](SECURITY.md), never to a
public issue.

## Setup

- [Bun](https://bun.sh) only. Do not use npm, yarn or npx: the lockfile is `bun.lock`, and CI
  checks it against `package.json`.
- Xcode on a Mac to build for iPhone, or an EAS development build (see [README.md](README.md)).
- Python 3.11 or later: `bun run test` runs the end-to-end bench's own tests with it.

```bash
bun i
bun run prebuild
bun run ios
```

## Before a pull request

```bash
bun run test    # typecheck, unit tests, bench tests, lint, format, i18n check, the guards, Expo Doctor
bun run check   # the read-only Biome pass CI also runs
```

- A bug fix comes with a test that fails without it.
- New UI text goes in `translations/en.json` only.
- TypeScript, formatted by Biome (`bun run lint`). Comments say why, not what.
- Adafin is a hard fork of Streamyfin and no longer merges from it. A fix ported from
  Streamyfin says which upstream commit it ports.

PR titles are plain sentences, such as "Offline manhwa chapters".

By contributing you agree that your contribution is published under the
[Mozilla Public License 2.0](LICENSE.txt).
