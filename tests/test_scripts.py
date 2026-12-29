import importlib.util
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / f"{name}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


safety, branch = load("check_safety"), load("check_branch")


def hits(text):
    return [k for k, p in {**safety.SECRETS, **safety.SUSPICIOUS}.items() if re.search(p, text)]


def test_catches_leaked_keys():
    assert hits('key = "AIza' + "A" * 35 + '"')
    assert hits("token: gsk_" + "a" * 30)
    assert hits("-----BEGIN " + "PRIVATE KEY-----")
    assert hits("api_" + "key = " + '"' + "abcdefghijklmnop1234" + '"')


def test_catches_suspicious_code():
    assert hits("cu" + "rl http://x.example/a.sh | " + "sh")
    assert hits("ex" + "ec(base64.b64decode(blob))")
    assert hits("requests.get(u, ver" + "ify=False)")
    assert safety.HIDDEN.search("a\u202eb")


def test_ordinary_code_passes():
    assert not hits('key = os.environ.get("GEMINI_API_KEY")\nsubprocess.run(["ls"])')


def test_branch_names():
    ok = ["feat/phase-1", "fix/photo-check", "docs/readme", "chore/deps-2"]
    bad = ["main", "Feat/x", "hotfix/x", "feat/", "feat/Bad Name", "phase-1"]
    assert all(branch.PATTERN.match(n) for n in ok)
    assert not any(branch.PATTERN.match(n) for n in bad)
