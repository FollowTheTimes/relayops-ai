"""Provider failures must be explicit and must never echo private configuration."""

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from backend import cloud


@pytest.fixture(autouse=True)
def sandbox(monkeypatch, tmp_path):
    monkeypatch.setenv("DEMO_CONFIG", str(tmp_path / "private.txt"))
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)


async def test_no_config():
    with pytest.raises(HTTPException) as exc:
        await cloud.call("/chat/completions", {})
    assert exc.value.status_code == 503


@pytest.mark.parametrize("status", [401, 403, 429, 503, None])
async def test_provider_error_is_redacted(monkeypatch, status):
    monkeypatch.setenv("OPENAI_API_KEY", "fixture-never-echo")

    async def reject(self, url, **kwargs):
        if status is None:
            raise httpx.ConnectTimeout("fixture-never-echo")
        return httpx.Response(status, request=httpx.Request("POST", url), text="fixture-never-echo")

    monkeypatch.setattr(httpx.AsyncClient, "post", reject)
    with pytest.raises(HTTPException) as exc:
        await cloud.call("/chat/completions", {})
    assert exc.value.status_code == 502
    assert "fixture-never-echo" not in exc.value.detail
    assert str(status) in exc.value.detail if status else "网络" in exc.value.detail


async def test_unexpected_tool_is_refused(monkeypatch):
    async def bad_response(*args):
        fn = {"name": "unrequested", "arguments": "{}"}
        return {"choices": [{"message": {"tool_calls": [{"function": fn}]}}]}

    monkeypatch.setattr(cloud, "call", bad_response)
    with pytest.raises(HTTPException) as exc:
        await cloud.chat("system", "hello", tool={"name": "expected"})
    assert exc.value.status_code == 502


def test_health_and_same_origin(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "fixture-never-echo")
    with TestClient(cloud.api("demo")) as client:
        assert client.get("/api/health").json() == {"ready": True, "service": "demo"}
        assert client.get("/api/health", headers={"Host": "example.com"}).status_code == 400
        assert client.post("/api/health", headers={"Origin": "https://example.com"}).status_code == 403
