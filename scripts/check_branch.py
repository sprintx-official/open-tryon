"""Branch name rule: feat/<name>, fix/<name>, docs/<name>, refactor/<name>, test/<name> or chore/<name>.
Lowercase letters, digits, dot, dash. `main` is allowed to exist but nobody commits on it.

    python scripts/check_branch.py            # checks the current branch (hook)
    python scripts/check_branch.py <name>     # checks a name (CI passes the PR branch)
"""
import re
import subprocess
import sys

PATTERN = re.compile(r"^(feat|fix|docs|refactor|test|chore)/[a-z0-9][a-z0-9._-]*$")


def main():
    name = sys.argv[1] if len(sys.argv) > 1 else subprocess.run(
        ["git", "rev-parse", "--abbrev-ref", "HEAD"], capture_output=True, text=True).stdout.strip()
    if name in ("main", "first") and len(sys.argv) > 1:
        print(f"Do not open a PR from '{name}'. Use a branch like feat/<name>.")
        return 1
    if name == "main":
        print("Do not commit on main. Create a branch like feat/<name> or fix/<name>.")
        return 1
    if not PATTERN.match(name):
        print(f"Branch name '{name}' is not allowed. Use feat/<name>, fix/<name>, docs/<name>, refactor/<name>, test/<name> or chore/<name> (lowercase).")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
