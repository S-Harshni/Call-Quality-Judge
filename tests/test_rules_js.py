"""The browser rule checks (docs/rules.js) must agree with callqa/rules.py on every example and eval transcript."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from callqa.rules import RULES
from callqa.transcript import from_text

ROOT = Path(__file__).resolve().parents[1]


def transcripts():
    out = [p.read_text(encoding="utf-8") for p in sorted((ROOT / "examples").glob("*.txt"))]
    data = json.loads((ROOT / "data" / "eval_set.json").read_text(encoding="utf-8"))
    for r in data["rows"]:
        out.append("\n".join(f"{t['speaker']}: {t['text']}" for t in r["turns"] if t["text"].strip()))
    return out


@pytest.mark.skipif(not shutil.which("node"), reason="node not installed")
def test_js_rules_match_python():
    texts = transcripts()
    js = ("const R=require(process.argv[1]);let d='';process.stdin.on('data',c=>d+=c).on('end',()=>"
          "console.log(JSON.stringify(JSON.parse(d).map(t=>R.run(t).verdicts))))")
    res = subprocess.run(["node", "-e", js, str(ROOT / "docs" / "rules.js")], input=json.dumps(texts), capture_output=True,
                         text=True, check=True, encoding="utf-8")
    for text, got in zip(texts, json.loads(res.stdout)):
        call = from_text(text)
        want = {k: list(f(call)) for k, f in RULES.items()}
        assert got == want, text[:200]
    assert len(texts) > 100
