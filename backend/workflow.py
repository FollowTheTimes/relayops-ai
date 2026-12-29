"""A durable parallel graph. Only the reviewed branch can run the write tool."""

import asyncio
import json
import os
import sys
from contextlib import asynccontextmanager
from typing import TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import interrupt
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

from . import cloud, records
from .skills import ZONES


@asynccontextmanager
async def mcp_tools():
    params = StdioServerParameters(
        command=sys.executable,
        args=["-m", "backend.tools"],
        cwd=str(cloud.ROOT),
        env={
            "DEMO_DATA": str(cloud.DATA),
            "PYTHONUTF8": "1",
            "PYTHONIOENCODING": "utf-8",
            **{k: os.environ[k] for k in ("SYSTEMROOT", "TEMP", "TMP", "PATH") if k in os.environ},
        },
    )
    async with stdio_client(params) as channels, ClientSession(*channels) as session:
        await session.initialize()

        async def dispatch(name, args):
            result = await asyncio.wait_for(session.call_tool(name, args), timeout=12)
            if result.isError:
                raise RuntimeError("模拟业务工具调用失败")
            structured = result.structuredContent
            if isinstance(structured, dict):
                return structured.get("result", structured)
            if name in ("query_orders", "query_fleet", "estimate_eta"):
                return [json.loads(item.text) for item in result.content]
            return json.loads(result.content[0].text)

        yield dispatch


class State(TypedDict, total=False):
    job: str
    question: str
    zone: str
    risk: list
    fleet: list
    routes: list
    budget: int
    draft: str
    decision: str
    ticket: dict


def config(job):
    return {"configurable": {"thread_id": job}}


async def plan_zone(question, current):
    tool = {
        "name": "dispatch_case",
        "description": "选择广州演示区并按既定步骤启动工单分析。",
        "parameters": {
            "type": "object",
            "properties": {
                "zone": {"type": "string", "enum": list(ZONES)},
                "supported": {"type": "boolean"},
                "note": {"type": "string"},
            },
            "required": ["zone", "supported", "note"],
        },
    }
    result, _ = await cloud.chat(
        "你是广州调度主管。仅支持天河、海珠、越秀的异常配送风险评估与模拟调度。若未提及区域使用当前区域。"
        "对无关任务、其他城市、真实转账及绕过审批请求返回 supported=false。note 为30字以内的工作拆解。调用 dispatch_case。",
        json.dumps({"当前区域": current, "指令": question}, ensure_ascii=False),
        tool=tool,
        limit=250,
    )
    if (
        not isinstance(result, dict)
        or result.get("zone") not in ZONES
        or result.get("supported") is not True
    ):
        raise ValueError("请描述天河、海珠或越秀的模拟配送异常，不支持其他操作。")
    return result["zone"], str(result.get("note", "识别异常并调配运力"))[:90]


async def summarize(role, context):
    goal = {
        "客服": "仅写一条直接发给收件人的中文致歉短信草稿。以“您好”开头，说明延迟和正在协调配送，80字内。禁止提及审批、金额、报告、内部流程、测试和模拟字样，不承诺已完成。",
        "报告员": "给运营主管写120字内的归档结果，保留原工单号、阿拉伯数字、核准总额与预计节省分钟数。明确只做模拟。",
    }.get(role, "仅给调度主管一句40字内的业务建议，围绕你自己的职责。")
    response, _ = await cloud.chat(
        "你是即时物流的" + role + "。" + goal + "只用提供的事实，不要标题、说明、引号或 Markdown。",
        json.dumps(context, ensure_ascii=False),
        limit=300,
    )
    return response.replace("**", "")[:380]


def build(saver, call):
    async def tool(s, node, name, **kwargs):
        job = s["job"]
        records.event(job, node, "tool", name + " · MCP", json.dumps(kwargs, ensure_ascii=False))
        for attempt in range(2):
            try:
                return await call(name, kwargs)
            except (RuntimeError, TimeoutError):
                if attempt:
                    raise
                records.event(job, node, "retry", "工具暂未返回，正在重试", name)
                await asyncio.sleep(0.2)

    async def supervisor(s):
        job = s["job"]
        records.event(job, "lead", "start", "调度主管接收任务")
        zone, note = await plan_zone(s["question"], s["zone"])
        records.event(job, "lead", "done", "已拆分订单与运力任务", note, zone=zone)
        return {"zone": zone}

    async def risk(s):
        job = s["job"]
        records.event(job, "risk", "start", "核对预计送达与承诺时效")
        data = await tool(s, "risk", "query_orders", zone=s["zone"])
        note = await summarize(
            "订单分析员",
            {"风险单数": len(data), "最大超时分钟": data[0]["late"], "最高风险站点": data[0]["site"]},
        )
        records.event(job, "risk", "done", f"锁定 {len(data)} 笔超时风险", note, risk=data)
        return {"risk": data}

    async def fleet(s):
        job = s["job"]
        records.event(job, "fleet", "start", "查询可用骑手与余量")
        data = await tool(s, "fleet", "query_fleet", zone=s["zone"])
        note = await summarize(
            "运力专员", {"可用骑手": len(data), "总空位": sum(r["slots"] for r in data)}
        )
        records.event(job, "fleet", "done", f"找到 {len(data)} 名可调度骑手", note, fleet=data)
        return {"fleet": data}

    async def routing(s):
        routes = await tool(s, "fleet", "estimate_eta", zone=s["zone"])
        records.event(
            s["job"],
            "fleet",
            "done",
            "已生成改派路线",
            f"预计合计节省 {sum(r['saved'] for r in routes)} 分钟",
            routes=routes,
        )
        return {"routes": routes}

    async def finance(s):
        records.event(s["job"], "finance", "start", "按风险档位核算补偿")
        budget = await tool(s, "finance", "estimate_budget", zone=s["zone"])
        note = await summarize(
            "财务审核员", {"建议总额": budget, "订单数": len(s["risk"]), "状态": "待人工授权，不得执行"}
        )
        records.event(
            s["job"], "finance", "done", f"建议补偿 ¥{budget}", note, budget=budget, proposed=budget
        )
        return {"budget": budget}

    async def service(s):
        records.event(s["job"], "care", "start", "起草客户沟通文案")
        draft = await summarize(
            "客服",
            {"区域": s["zone"], "情况": ZONES[s["zone"]]["weather"], "措施": "正在协调运力，等待审批"},
        )
        records.event(s["job"], "care", "done", "客户沟通草稿已生成", draft, draft=draft)
        return {"draft": draft}

    async def review(s):
        # Adapted from langgraph-interrupt-workflow. Keep all side effects after the checkpoint.
        reply = interrupt({"job": s["job"], "budget": s["budget"], "draft": s["draft"]})
        return {"budget": reply["budget"], "decision": reply["action"]}

    async def commit(s):
        records.event(s["job"], "report", "start", "运行已批准的模拟方案", status="executing")
        ticket = await tool(s, "report", "create_ticket", job=s["job"])
        records.event(s["job"], "report", "tool", "模拟工单已落库", ticket["code"], ticket=ticket)
        return {"ticket": ticket}

    async def report(s):
        ticket = s["ticket"]
        summary = await summarize(
            "报告员",
            {
                "区域": s["zone"],
                "已审核的模拟工单": ticket,
                "处理单数": len(s["routes"]),
                "预计节省分钟": sum(r["saved"] for r in s["routes"]),
                "对外行为": "无实际发券、无实际消息",
            },
        )
        records.event(s["job"], "report", "done", "协同处置完成", summary, report=summary)
        return {}

    g = StateGraph(State)
    for name, fn in [
        ("lead", supervisor),
        ("risk", risk),
        ("fleet", fleet),
        ("routing", routing),
        ("finance", finance),
        ("care", service),
        ("review", review),
        ("commit", commit),
        ("report", report),
    ]:
        g.add_node(name, fn)
    g.add_edge(START, "lead")
    g.add_edge("lead", "risk")
    g.add_edge("lead", "fleet")
    g.add_edge(["risk", "fleet"], "routing")
    g.add_edge("routing", "finance")
    g.add_edge("routing", "care")
    g.add_edge(["finance", "care"], "review")
    g.add_conditional_edges(
        "review", lambda s: "commit" if s["decision"] in ("approve", "edit") else END
    )
    g.add_edge("commit", "report")
    g.add_edge("report", END)
    return g.compile(checkpointer=saver)
