"""Deterministic skills shared by the MCP server and the test harness."""

import json
import math
import os
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Literal

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(os.getenv("DEMO_DATA", ROOT / "data-local"))
DATA.mkdir(parents=True, exist_ok=True)
ZONES = {
    record["zone"]: record
    for record in json.loads((ROOT / "data/city.json").read_text(encoding="utf-8"))
}
Zone = Literal["天河", "海珠", "越秀"]


def query_orders(zone: Zone) -> list[dict]:
    """List orders that will exceed the SLA, highest risk first."""
    rows = [{**o, "late": o["eta"] - o["limit"]} for o in ZONES[zone]["orders"] if o["eta"] > o["limit"]]
    return sorted(rows, key=lambda o: -o["late"])


def query_fleet(zone: Zone) -> list[dict]:
    """List riders who have at least one open slot."""
    return [
        {**r, "slots": r["capacity"] - r["load"]}
        for r in ZONES[zone]["riders"]
        if r["load"] < r["capacity"]
    ]


def estimate_eta(zone: Zone) -> list[dict]:
    """Greedy assignment by excess minutes, distance and current load. Never exceed capacity."""
    riders = query_fleet(zone)
    plans = []
    for o in query_orders(zone):

        def score(r):
            return math.hypot(o["x"] - r["x"], o["y"] - r["y"]) + r["load"] * 44

        r = min((r for r in riders if r["slots"] > 0), key=score)
        eta = min(o["eta"], 12 + int(score(r) / 13) + r["load"] * 2)
        plans.append(
            {
                "order": o["id"],
                "rider": r["id"],
                "before": o["eta"],
                "after": eta,
                "saved": o["eta"] - eta,
                "late": o["late"],
                "site": o["site"],
                "limit": o["limit"],
            }
        )
        r["slots"] -= 1
        r["load"] += 1
    return plans


def estimate_budget(zone: Zone) -> int:
    """Propose a 12/8/5 yuan voucher according to risk minutes. No real transfer."""
    return sum(12 if o["late"] >= 12 else 8 if o["late"] >= 7 else 5 for o in query_orders(zone))


def connection():
    db = sqlite3.connect(DATA / "dispatch.sqlite", timeout=10)
    db.executescript("""CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, data TEXT, rev INTEGER);
    CREATE TABLE IF NOT EXISTS tickets(job TEXT PRIMARY KEY, code TEXT, yuan INTEGER);""")
    return db


def create_ticket(job: str) -> dict:
    """Commit one simulated ticket per approved task. No billing or external messaging."""
    with closing(connection()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT data FROM jobs WHERE id=?", [job]).fetchone()
        if not row:
            raise ValueError("没有此任务")
        state = json.loads(row[0])
        if state.get("decision") not in ("approve", "edit") or state.get("status") not in (
            "executing",
            "completed",
        ):
            raise ValueError("尚未批准")
        db.execute(
            "INSERT OR IGNORE INTO tickets VALUES(?,?,?)",
            (job, "TK-" + job[:8].upper(), state["budget"]),
        )
        code, yuan = db.execute("SELECT code,yuan FROM tickets WHERE job=?", [job]).fetchone()
    return {"code": code, "budget": yuan, "simulation": True}
