import json
from pathlib import Path

import pytest

from callqa import llm
from callqa.__main__ import main
from callqa.judge import judge_rules_only
from callqa.transcript import from_file

EX = Path(__file__).resolve().parents[1] / "examples"


def test_provider_defaults_to_local_ollama():
    assert llm.provider_config({}) == ("ollama", "http://localhost:11434/api/chat", "")


def test_openai_compatible_provider_and_validation():
    env = {"CALLQA_PROVIDER": "openai", "CALLQA_BASE_URL": "https://api.groq.com/openai/v1/", "CALLQA_API_KEY": "k"}
    assert llm.provider_config(env) == ("openai", "https://api.groq.com/openai/v1/chat/completions", "k")
    with pytest.raises(ValueError):
        llm.provider_config({"CALLQA_PROVIDER": "openai"})  # OpenAI itself needs a key
    with pytest.raises(ValueError):
        llm.provider_config({"CALLQA_PROVIDER": "bogus"})


def test_openai_request_shape(monkeypatch):
    seen = {}

    class R:
        status_code = 200
        def raise_for_status(self): pass
        def json(self): return {"choices": [{"message": {"content": '{"verdict": "pass"}'}}]}

    def post(url, json, headers, timeout):
        seen.update(url=url, body=json, headers=headers)
        return R()

    monkeypatch.setattr(llm.httpx, "post", post)
    m = llm.ChatModel("gpt-x", url="https://x/v1/chat/completions", provider="openai", api_key="k")
    text, _ = m.chat([{"role": "user", "content": "hi"}], json_mode=True)
    assert text == '{"verdict": "pass"}'
    assert seen["headers"] == {"Authorization": "Bearer k"}
    assert seen["body"]["response_format"] == {"type": "json_object"} and seen["body"]["model"] == "gpt-x"


def test_demo_mode_runs_rules_without_llm(capsys):
    v = judge_rules_only(from_file(EX / "hinglish_repeat_question.txt"))
    assert set(v) == {"language", "repeat_question", "next_step"} and v["repeat_question"].fail
    main(["score", "--demo", "--json", str(EX / "hindi_rude_no_next_step.txt")])
    out = json.loads(capsys.readouterr().out)
    assert out["mode"].startswith("demo") and out["checks"]["next_step"]["fail"]
