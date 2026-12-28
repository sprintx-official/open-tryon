## What and why

<!-- One concern per PR. Keep it small (about 400 changed lines at most). -->

## Checklist

- [ ] Branch name follows `feat/<name>`, `fix/<name>`, `docs/<name>`, `refactor/<name>`, `test/<name>` or `chore/<name>`
- [ ] PR title follows `type: short message` (max 60 characters)
- [ ] `pytest` passes and `python scripts/check_safety.py --all` passes
- [ ] No keys, tokens, `.env` files or real user photos in the change
- [ ] No new dependency, or I asked first and wrote why
- [ ] I read the whole diff, including notebooks and scripts, and there is nothing I do not understand (no obfuscated, downloaded or auto-run code)
- [ ] New provider: licence and photo handling checked (see `docs/adding-a-provider.md`)
- [ ] Tests added or updated for behaviour changes

## Review

Needs **1 approval from someone other than the author**. Nobody, and no tool, merges its own PR or turns on auto-merge.
