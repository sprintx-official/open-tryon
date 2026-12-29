#!/bin/sh
# One-time, after cloning: turn on the repo's git hooks.
cd "$(dirname "$0")/.." && git config core.hooksPath .githooks && echo "hooks enabled"
