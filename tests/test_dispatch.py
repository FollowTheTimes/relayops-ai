import asyncio
import time
from contextlib import asynccontextmanager, closing

import pytest
from fastapi.testclient import TestClient

from backend import cloud, skills, workflow
from backend.main import app


@pytest.fixture(autouse=True)
def environment(monkeypatch, tmp_path):
    monkeypatch.setattr(cloud, "DATA", tmp_path)
    monkeypatch.setattr(skills, "DATA", tmp_path)

    @asynccontextmanager
    async def tools():
        async def invoke(name, args):
            return getattr(skills, name)(**args)

        yield invoke

    async def plan(question, current):
        return current, "处理"

    async def summary(role, data):
        await asyncio.sleep(0.035)
        return role + "模拟结论"

    monkeypatch.setattr(workflow, "mcp_tools", tools)
    monkeypatch.setattr(workflow, "plan_zone", plan)
    monkeypatch.setattr(workflow, "summarize", summary)


def start(client):
    return client.post("/api/runs", json={"question": "天河暴雨，分析订单"}).json()["id"]


def settle(c, j):
    for _ in range(180):
        job = c.get("/api/runs/" + j).json()
        if job["status"] not in ("running", "executing"):
            return job
        time.sleep(0.03)
    pytest.fail("run did not settle")


@pytest.mark.parametrize("zone", skills.ZONES)
def test_routes(zone):
    routes = skills.estimate_eta(zone)
    assert all(0 < r["after"] <= r["before"] for r in routes)
    assert len(routes) == len(skills.query_orders(zone))
    for rider in skills.query_fleet(zone):
        assert sum(r["rider"] == rider["id"] for r in routes) <= rider["slots"]


def test_restart_idempotence_and_sse():
    with TestClient(app) as c:
        j = start(c)
        pause = settle(c, j)
        assert pause["status"] == "waiting" and pause["budget"] == 62
        assert sum(p["saved"] for p in pause["routes"]) == 117
        events = [(e["node"], e["kind"]) for e in pause["events"]]
        assert events.index(("fleet", "start")) < events.index(("risk", "done"))
        assert events.index(("risk", "start")) < events.index(("fleet", "done"))
        assert "waiting" in c.get("/api/runs/" + j + "/events").text
        with pytest.raises(ValueError):
            skills.create_ticket(j)
    with TestClient(app) as c:
        path = "/api/runs/" + j + "/decision"
        assert c.post(path, json={"budget": 10, "action": "approve"}).status_code == 422
        edit = {"action": "edit", "budget": 50}
        assert c.post(path, json=edit).is_success
        assert c.post(path, json=edit).status_code == 409
        final = settle(c, j)
        assert final["status"] == "completed" and final["ticket"]["budget"] == 50
        assert skills.create_ticket(j) == final["ticket"]
        assert c.post(path, json=edit).status_code == 409
        with closing(skills.connection()) as db:
            assert db.execute("SELECT count(*) FROM tickets").fetchone()[0] == 1
        assert c.post("/api/reset").is_success
        assert not c.get("/api/runs").json()


def test_reject_and_restart():
    with TestClient(app) as c:
        j = start(c)
        settle(c, j)
        path = "/api/runs/" + j + "/decision"
        assert c.post(path, json={"budget": 62, "action": "reject"}).is_success
        final = settle(c, j)
        assert final["status"] == "rejected" and "ticket" not in final
        assert c.post(path, json={"budget": 62, "action": "approve"}).status_code == 409
        j2 = start(c)
        assert j != j2
        settle(c, j2)
        c.post("/api/runs/" + j2 + "/decision", json={"budget": 62, "action": "approve"})
        assert settle(c, j2)["status"] == "completed"


def test_failure_can_resume(monkeypatch):
    attempts = []
    original = workflow.summarize

    async def sometimes(role, ctx):
        if role == "财务审核员" and not attempts:
            attempts.append(1)
            raise TimeoutError
        return await original(role, ctx)

    monkeypatch.setattr(workflow, "summarize", sometimes)
    with TestClient(app) as c:
        jid = start(c)
        assert settle(c, jid)["status"] == "failed"
        c.post("/api/runs/" + jid + "/retry")
        assert settle(c, jid)["status"] == "waiting"


@pytest.mark.parametrize("value", [-1, 501, 5.5, "30"])
def test_invalid_money(value):
    with TestClient(app) as c:
        assert (
            c.post("/api/runs/foo/decision", json={"action": "edit", "budget": value}).status_code == 422
        )
