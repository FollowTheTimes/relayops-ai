"""Small local audit ledger. A revision and its event history commit together."""

import json
import uuid
from contextlib import closing
from datetime import datetime, timezone

from fastapi import HTTPException

from .skills import connection


def now():
    return datetime.now(timezone.utc).isoformat()


def create(question, zone):
    data = dict(
        id=uuid.uuid4().hex,
        question=question,
        zone=zone,
        events=[],
        status="running",
        created=now(),
        rev=0,
    )
    with closing(connection()) as db, db:
        db.execute("INSERT INTO jobs VALUES(?,?,0)", (data["id"], json.dumps(data)))
    return data


def get(job):
    with closing(connection()) as db:
        row = db.execute("SELECT data FROM jobs WHERE id=?", [job]).fetchone()
        if not row:
            raise HTTPException(404, "任务不存在")
        return json.loads(row[0])


def recent(limit=50):
    with closing(connection()) as db:
        return [
            json.loads(row[0])
            for row in db.execute("SELECT data FROM jobs ORDER BY rowid DESC LIMIT ?", [limit])
        ]


def event(job, node, kind, title, detail="", **patch):
    with closing(connection()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        data = json.loads(db.execute("SELECT data FROM jobs WHERE id=?", [job]).fetchone()[0])
        data.update(patch)
        data["rev"] += 1
        data["events"].append(dict(at=now(), node=node, kind=kind, title=title, detail=detail))
        db.execute(
            "UPDATE jobs SET data=?,rev=? WHERE id=?",
            (json.dumps(data, ensure_ascii=False), data["rev"], job),
        )
        return data


def reset():
    with closing(connection()) as db, db:
        db.execute("DELETE FROM tickets")
        db.execute("DELETE FROM jobs")
