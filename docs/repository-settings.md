# GitHub settings to turn on (an admin does this once)

Files in the repo cannot enforce these. Set them in GitHub under Settings:

- Branches -> add a rule for `main`: require a pull request, require **1 approval** from someone other than the author, require the `ci` and `pr-title` checks, block force pushes, do not allow bypassing.
- General -> Pull Requests -> **turn off "Allow auto-merge"**.
- Add a `CODEOWNERS` file with the maintainers' GitHub usernames once they are decided.
