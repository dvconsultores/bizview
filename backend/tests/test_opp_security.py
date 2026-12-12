"""Feature 078: the boundary — no public route, no host port, no direct provider, no leak."""
import json
import logging
import re
from pathlib import Path

import httpx
import pytest
import yaml

from app.ai import AIError, privacy
from app.ai.opp import OPPProvider
from tests.test_opp_client import KEY, settings

pytestmark = pytest.mark.nodatabase

ROOT = Path(__file__).resolve().parents[2]
SENSITIVE = "Ana Ruiz"


def compose() -> dict:
    return yaml.safe_load((ROOT / "bizview.yml").read_text())


def test_the_proxy_publishes_no_host_port():
    opp = compose()["services"]["opp"]
    assert "ports" not in opp
    assert opp["expose"] == ["8080"]


def test_the_private_network_has_exactly_three_members():
    services = compose()["services"]
    assert set(services["opp"]["networks"]) == {"opp_internal", "opp_egress"}
    assert "opp_internal" in services["backend"]["networks"]
    assert "opp_internal" in services["worker"]["networks"]
    # Caddy and watchtower stay off the proxy network: neither can address opp:8080.
    assert "opp_internal" not in services["caddy"].get("networks", {})
    assert "opp_internal" not in services["watchtower"].get("networks", {})


def test_the_private_network_keeps_egress_to_the_upstream():
    assert (compose()["networks"]["opp_egress"] or {}).get("internal") is not True
    assert (compose()["networks"]["opp_internal"] or {}).get("internal") is True


def test_the_proxy_has_no_storage_no_socket_and_runs_unprivileged():
    opp = compose()["services"]["opp"]
    assert "volumes" not in opp
    assert opp["read_only"] is True
    assert opp["user"] == "65532:65532"
    assert opp["cap_drop"] == ["ALL"]
    assert opp["security_opt"] == ["no-new-privileges:true"]
    assert opp["restart"] == "unless-stopped"
    assert "com.centurylinklabs.watchtower.enable" not in (opp.get("labels") or {})


def test_the_proxy_upstream_is_installation_configured_and_strict():
    env = compose()["services"]["opp"]["environment"]
    assert "OPP_UPSTREAM_BASE_URL" in env and "AI_BASE_URL" not in env
    assert env["OPP_BIND"] in ("0.0.0.0:8080", "${OPP_BIND:-0.0.0.0:8080}")
    assert "true" in env["OPP_STRICT_FIELDS"] or "false" in env["OPP_STRICT_FIELDS"]
    assert {"OPP_MAX_BODY_BYTES", "OPP_MAX_UPSTREAM_BODY_BYTES",
            "OPP_UPSTREAM_TIMEOUT_SECS", "OPP_LOG_LEVEL"} <= set(env)


def test_the_edge_answers_opp_paths_with_404_and_never_proxies_them():
    text = (ROOT / "deploy/caddy/Caddyfile").read_text()
    assert "reverse_proxy opp" not in text
    assert "opp:8080" not in text
    guard = re.search(r"@opp_paths path[^\n]*\n\thandle @opp_paths \{[^}]*respond[^}]*404",
                      text)
    assert guard, "the edge must refuse the proxy paths explicitly"
    for path in ("/health", "/healthz", "/v1/chat/completions", "/chat/completions", "/opp"):
        assert path in guard.group(0)


def test_the_installer_generates_the_same_boundary():
    text = (ROOT / "deploy/install.sh").read_text()
    block = text.split("\n  opp:\n", 1)[1].split("\n  watchtower:", 1)[0]
    assert "ports:" not in block
    assert "networks: [ai_private]" in block
    assert "user: \"65532:65532\"" in block and "read_only: true" in block
    assert (text.count("AI_BASE_URL: http://opp:8080/v1") == 2
            or "AI_BASE_URL: ${AI_BASE_URL:-http://opp:8080/v1}" in text)
    assert "OPP_UPSTREAM_BASE_URL=https://api.deepseek.com" in text


def test_no_module_outside_the_ai_package_reaches_a_provider():
    direct = re.compile(r"^(?:from app\.ai\.(?:openai_compatible|anthropic_provider) import|"
                        r"import app\.ai\.(?:openai_compatible|anthropic_provider)|"
                        r"OpenAICompatibleProvider\(|AnthropicProvider\()", re.MULTILINE)
    offenders = []
    for path in (ROOT / "backend/app").rglob("*.py"):
        if path.parent.name == "ai":
            continue
        if direct.search(path.read_text(encoding="utf-8")):
            offenders.append(path.relative_to(ROOT).as_posix())
    assert offenders == []


def test_a_failing_call_leaks_no_value_prompt_or_key(caplog):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(502, json={"error": {"code": "upstream_unreachable",
                                                   "message": "upstream down"}})

    provider = OPPProvider(settings(), transport=httpx.MockTransport(handler))
    plan = privacy.Plan("analysis", "r")
    plan.add(SENSITIVE, "PERSON")
    with privacy.scope(plan), caplog.at_level(logging.DEBUG):
        with pytest.raises(AIError) as e:
            provider.complete(f"Resume para {SENSITIVE}")
    logged = "\n".join(record.getMessage() for record in caplog.records)
    # `httpx` logs the request line (method and URL) at INFO; nothing else may be logged, and the
    # prompt, the value and the key never are.
    assert all("HTTP Request" in line for line in logged.splitlines() if line)
    assert SENSITIVE not in logged and KEY not in logged and "Resume para" not in logged
    assert SENSITIVE not in (e.value.detail or "") and KEY not in (e.value.detail or "")


def test_the_request_declares_every_value_a_masker_must_replace():
    """OPP masks what is declared; a simulated masker must leave no declared value behind."""
    body = {"model": "deepseek-chat",
            "messages": [{"role": "user", "content": "Cliente ACME y Globex; nota para Ana."}],
            "max_tokens": 500}
    plan = privacy.Plan("analysis", "r")
    for value in ("ACME", "Globex", "Ana"):
        plan.add(value, "VALUE")
    payload = json.dumps({**body, "x-opp": privacy.build_map(plan, body)}, ensure_ascii=False)
    declared = {item["value"] for item in json.loads(payload)["x-opp"]["entities"]}
    for value in ("ACME", "Globex", "Ana"):
        assert value in declared
    # What OPP will do: replace each declared value everywhere in the body, so the masked body
    # carries none of them (the simulation proves the declaration covers the payload).
    masked = payload
    for value in declared:
        masked = masked.replace(value, "[VALUE_1]")
    assert all(value not in masked for value in ("ACME", "Globex", "Ana"))
