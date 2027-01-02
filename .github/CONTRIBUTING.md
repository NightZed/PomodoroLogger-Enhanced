# How to contribute 🌟

I'm really happy you're reading this.😄 Thanks for taking the time to contribute!👍

- Pomodoro Logger Enhanced's roadmap is shown on the [issue page](https://github.com/NightZed/PomodoroLogger-Enhanced/issues)
- If you find a bug or want a new feature, [create an issue](https://github.com/NightZed/PomodoroLogger-Enhanced/issues)
- If you want to work on an issue, comment on it to let me know

Start with [`AGENTS.md`](../AGENTS.md) — workflow pointers, global guardrails, and the area index.
Area-specific constraints and the reason behind each live under [`docs/architecture/`](../docs/architecture); testing standards in [`docs/testing_standards.md`](../docs/testing_standards.md); review-time standards in [`CODING_STANDARDS.md`](../CODING_STANDARDS.md).

## Setup

You need Node.js 26.13+ (local development, tests and all CI workflows run Node.js 26.x; semantic-release 26 requires >= 26.13) and pnpm 11 (pinned in `packageManager`).
A global `node-gyp` is not needed — `electron-builder` rebuilds the native modules during `postinstall`.

```sh
pnpm           # install
pnpm build     # typecheck, then both webpack bundles
pnpm test
```

Start the dev servers:

```sh
pnpm start        # main-process watch + renderer dev server on :2003
```

```sh
npx electron .    # in a second terminal; pnpm start does not launch Electron
```

On Windows use PowerShell 7 for the commands above.

> **Installing from mainland China?** If downloads stall, point them at a mirror in the same
> shell _before_ running `pnpm`. The variables only apply to that session.
>
> ```powershell
> $env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
> $env:ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/'
> ```
>
> Or add `registry=https://registry.npmmirror.com` to `~/.npmrc`, which pnpm also reads.

## Before you push

Run `pnpm typecheck && pnpm lint` (about 11 seconds). Husky then runs prettier and `eslint --fix` on what you stage.

Commits follow [Conventional Commits](https://www.conventionalcommits.org/) (enforced by commitlint): keep `type` and `scope` lowercase English and write the subject and body in Chinese or English, e.g. `fix(timer): fix some timer errors`.
The type decides the version semantic-release cuts; the release process itself is in [`docs/architecture/build-release.md`](../docs/architecture/build-release.md).

## Style

- Use styled-components; don't add standalone CSS or Sass files ([why](../docs/architecture/renderer.md)).
- Follow the linter.
- All in-app notifications go through the [feedback layer](../src/renderer/components/feedback); don't import antd's `message` / `notification` directly ([which channel](../docs/architecture/process-ipc.md)).
- Transpilation is Babel 8: don't add a loader that depends on the TypeScript compiler API ([why](../docs/architecture/build-release.md)).
