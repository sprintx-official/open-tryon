# Publishing to npm

Nothing is published yet. Nobody publishes from a laptop and nothing publishes by itself.

## Decide first

- [ ] **npm scope.** The packages are named `@open-tryon/*` as a placeholder. Create the npm organisation (or rename in every `package.json`, import and doc).
- [ ] **Licence.** `package.json` says `MIT` as a placeholder and the repo has no `LICENSE` file. Pick the licence, add `LICENSE` at the repo root and copy it into each package.
- [ ] **Repository URL** in each `package.json` (`repository`) is correct.

## One-time setup

- [ ] npm organisation exists; an automation token is saved as the `NPM_TOKEN` secret in a GitHub environment called `npm-publish` that **requires a reviewer's approval**.
- [ ] Branch protection on `main` (see `docs/repository-settings.md` at the repo root).

## Each release

1. On a branch, run `pnpm changeset`. Pick the packages and the change type. Commit the generated file in `.changeset/`.
2. After that PR is reviewed and merged by a person, on a branch run `pnpm version-packages` (bumps versions, writes changelogs). Open a PR, get 1 review, merge.
3. Run the `sdk-release` workflow manually (Actions tab). The reviewer approves the `npm-publish` environment. It type-checks, tests, builds and runs `changeset publish --provenance`.
4. Check the packages on npm and install them in a clean project.

All packages share one version (`fixed` in `.changeset/config.json`).

## What gets published

Only `dist/` and `package.json` (and the README): see `files` in each package. ESM and CommonJS builds, type declarations for both, source maps. `@open-tryon/core` is a peer dependency of every other package so apps load one copy.

Check before a release:

```
pnpm check
cd packages/core && pnpm pack --dry-run
```
