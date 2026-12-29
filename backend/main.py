"""Loopback API with monotonic revisions, SSE observation and resumable approvals."""

import asyncio
import json
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import HTTPException, Request
from fastapi.responses import StreamingResponse
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from langgraph.types import Command
from pydantic import BaseModel, Field

from . import cloud, records, workflow
from .skills import Zone

tasks: dict[str, asyncio.Task] = {}


@asynccontextmanager
async def lifespan(app):
    async with (
        AsyncSqliteSaver.from_conn_string(str(cloud.DATA / "checkpoints.sqlite")) as saver,
        workflow.mcp_tools() as call,
    ):
        app.state.graph = workflow.build(saver, call)
        app.state.saver = saver
        for job in records.recent(limit=-1):
            if job["status"] in ("running", "executing"):
                snap = await app.state.graph.aget_state(workflow.config(job["id"]))
                if snap.interrupts and not job.get("decision"):
                    records.event(job["id"], "review", "wait", "已恢复待审批任务", status="waiting")
                elif job.get("report"):
                    records.event(job["id"], "report", "done", "归档已恢复", status="completed")
                else:
                    records.event(
                        job["id"], "lead", "error", "上次执行已中断，可从检查点继续", status="failed"
                    )
        try:
            yield
        finally:
            for pending in list(tasks.values()):
                pending.cancel()
            await asyncio.gather(*list(tasks.values()), return_exceptions=True)


app = cloud.api("RelayOps", lifespan=lifespan)


class Task(BaseModel):
    question: str = Field(min_length=1, max_length=350, pattern=r"\S")
    zone: Zone = "天河"


class Decision(BaseModel):
    action: Literal["approve", "edit", "reject"]
    budget: int = Field(ge=0, le=500, strict=True)
    comment: str = Field(default="", max_length=180)


async def execute(job, payload):
    try:
        await app.state.graph.ainvoke(payload, workflow.config(job))
        snap = await app.state.graph.aget_state(workflow.config(job))
        current = records.get(job)
        if snap.interrupts:
            records.event(
                job, "review", "wait", "等待人工审批", "可通过、修改金额或驳回", status="waiting"
            )
        elif current.get("decision") == "reject":
            records.event(
                job, "review", "reject", "方案已驳回", "未创建工单，可重新发起", status="rejected"
            )
        elif current.get("report") and current.get("ticket"):
            records.event(
                job, "report", "done", "报告已归档", current["ticket"]["code"], status="completed"
            )
        else:
            raise RuntimeError("Incomplete execution")
    except Exception as exc:
        detail = (
            exc.detail
            if isinstance(exc, HTTPException)
            else "请检查本机服务或云端连接，重试将沿用原任务。"
        )
        if isinstance(exc, ValueError) and str(exc).startswith("请描述"):
            detail = str(exc)
        records.event(job, "lead", "error", "执行暂停", detail, status="failed")
    finally:
        tasks.pop(job, None)


def launch(job, payload):
    if job in tasks:
        raise HTTPException(409, "任务正在执行")
    tasks[job] = asyncio.create_task(execute(job, payload))


@app.post("/api/runs")
async def submit(body: Task):
    data = records.create(body.question, body.zone)
    launch(data["id"], {"job": data["id"], **body.model_dump()})
    return data


@app.get("/api/runs")
def list_runs():
    return records.recent()


@app.get("/api/runs/{job}")
def lookup(job: str):
    return records.get(job)


@app.post("/api/runs/{job}/decision")
async def decide(job: str, body: Decision):
    data = records.get(job)
    if data["status"] != "waiting" or job in tasks:
        raise HTTPException(409, "此任务已处理或尚未进入审批")
    if body.action == "approve" and body.budget != data["proposed"]:
        raise HTTPException(422, "金额已变更，请选择修改审批")
    if body.action == "reject":
        body.budget = data["proposed"]
    change = records.event(
        job,
        "review",
        "reject" if body.action == "reject" else "done",
        "人工驳回" if body.action == "reject" else f"人工确认 ¥{body.budget}",
        body.comment,
        status="executing",
        decision=body.action,
        budget=body.budget,
    )
    launch(job, Command(resume=body.model_dump()))
    return change


@app.post("/api/runs/{job}/retry")
async def retry(job: str):
    data = records.get(job)
    if data["status"] != "failed" or job in tasks:
        raise HTTPException(409, "只有中断任务可以重试")
    snap = await app.state.graph.aget_state(workflow.config(job))
    payload = None
    if snap.interrupts and data.get("decision"):
        payload = Command(resume={"action": data["decision"], "budget": data["budget"]})
    elif not snap.values:
        payload = {"job": job, "question": data["question"], "zone": data["zone"]}
    changed = records.event(
        job, "lead", "retry", "从检查点恢复", status="executing" if data.get("decision") else "running"
    )
    launch(job, payload)
    return changed


@app.get("/api/runs/{job}/events")
async def watch(job: str, request: Request):
    records.get(job)

    async def stream():
        rev = -1
        while not await request.is_disconnected():
            row = records.get(job)
            if row["rev"] != rev:
                rev = row["rev"]
                yield f"id: {rev}\ndata: {json.dumps(row, ensure_ascii=False)}\n\n"
            if row["status"] not in ("running", "executing"):
                break
            await asyncio.sleep(0.24)

    return StreamingResponse(
        stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"}
    )


@app.post("/api/reset")
async def reset():
    if tasks:
        raise HTTPException(409, "请等待任务结束后重置")
    for job in records.recent(limit=-1):
        await app.state.saver.adelete_thread(job["id"])
    records.reset()
    return {"ok": True}


if __name__ == "__main__":
    cloud.serve(app, 8713)
