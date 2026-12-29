"""Safety scan: secrets and suspicious code in the files you are about to commit (or all tracked files in CI).

    python scripts/check_safety.py            # staged files (hook)
    python scripts/check_safety.py --all      # every tracked file (CI)

It is a tripwire, not a guarantee: it catches the common cases (leaked keys, run-what-was-downloaded,
obfuscated exec, hidden unicode). A human still reviews every PR.
"""
import re
import subprocess
import sys
from pathlib import Path

SKIP_DIRS = ("third_party/", "models/", "outputs/", "inputs/", "node_modules/", ".venv/")
SKIP_EXT = {".jpg", ".jpeg", ".png", ".gif", ".zip", ".pdf", ".ico", ".webp", ".onnx", ".pt", ".safetensors", ".ckpt"}
SELF = {"scripts/check_safety.py"}

SECRETS = {
    "Google API key": r"AIza[0-9A-Za-z_\-]{35}",
    "Groq key": r"gsk_[0-9A-Za-z]{20,}",
    "OpenAI/Anthropic-style key": r"sk-(?:ant-)?[0-9A-Za-z_\-]{20,}",
    "GitHub token": r"gh[pousr]_[0-9A-Za-z]{30,}",
    "AWS access key": r"AKIA[0-9A-Z]{16}",
    "Private key block": r"-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----",
    "Hard-coded secret": r"(?i)\b(api[_-]?key|secret|token|password)\b\s*[:=]\s*['\"][^'\"\s]{16,}['\"]",
}
SUSPICIOUS = {
    "download piped into a shell": r"(curl|wget)[^\n|]*\|\s*(sudo\s+)?(ba|z)?sh\b",
    "exec/eval of decoded data": r"\b(exec|eval)\s*\(\s*(base64\.|codecs\.decode|zlib\.decompress|bytes\.fromhex)",
    "exec/eval of a download": r"\b(exec|eval)\s*\(\s*(requests|urllib|httpx)",
    "dynamic import of encoded name": r"__import__\s*\(\s*(base64|codecs)",
    "shell=True with a variable": r"subprocess\.\w+\([^)\n]*(f['\"]|\+|%|\.format)[^)\n]*shell\s*=\s*True",
    "certificate check disabled": r"(verify\s*=\s*False|CERT_NONE|_create_unverified_context)",
    "very long base64 blob": r"['\"][A-Za-z0-9+/]{400,}={0,2}['\"]",
}
HIDDEN = re.compile("[\u202a-\u202e\u2066-\u2069\u200b-\u200f\u2060\ufeff]")
FORBIDDEN_NAMES = re.compile(r"(^|/)(\.env(\..*)?|.*\.pem|.*\.key|id_rsa|credentials\.json)$")


def files(all_files):
    cmd = ["git", "ls-files"] if all_files else ["git", "diff", "--cached", "--name-only", "--diff-filter=ACMR"]
    out = subprocess.run(cmd, capture_output=True, text=True, check=True).stdout.split("\n")
    return [f for f in out if f and not f.startswith(SKIP_DIRS) and Path(f).suffix.lower() not in SKIP_EXT and f not in SELF]


def main():
    problems = []
    for f in files("--all" in sys.argv):
        if FORBIDDEN_NAMES.search(f) and not f.endswith(".env.example"):
            problems.append(f"{f}: file type must never be committed (keys, .env, credentials)")
            continue
        try:
            text = Path(f).read_text(errors="strict")
        except (UnicodeDecodeError, FileNotFoundError, IsADirectoryError):
            continue
        for label, pat in {**SECRETS, **SUSPICIOUS}.items():
            m = re.search(pat, text)
            if m:
                line = text.count("\n", 0, m.start()) + 1
                problems.append(f"{f}:{line}: {label}")
        if HIDDEN.search(text):
            problems.append(f"{f}: hidden or direction-changing unicode characters")
    if problems:
        print("Safety scan failed:\n  " + "\n  ".join(problems))
        print("If a hit is a false alarm, fix the code so it does not look like that, or ask a maintainer. Do not bypass the hook.")
        return 1
    print("Safety scan passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
