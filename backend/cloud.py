"""The browser only contacts this loopback service. No secrets in the frontend."""

import json
import os
import re
import webbrowser
from pathlib import Path
from threading import Timer

import httpx
import uvicorn
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(os.environ.get("DEMO_DATA", ROOT / "data-local"))
DATA.mkdir(parents=True, exist_ok=True)


def config():
    path = Path(os.getenv("DEMO_CONFIG", ROOT.parent / "apikey.txt"))
    contents = path.read_text(encoding="utf-8-sig") if path.is_file() else ""
    values = {
        k: v.strip().strip("\"'")
        for k, v in re.findall(
            r"(?m)^[ \t]*(api-key|base-url|model-name|model|chat-path)[ \t]*:[ \t]*(.+)$", contents
        )
    }
    return (
        (
            os.getenv("OPENAI_BASE_URL")
            or values.get("base-url", "https://dashscope.aliyuncs.com/compatible-mode/v1")
        ).rstrip("/"),
        (os.getenv("OPENAI_API_KEY") or values.get("api-key", "")),
        os.getenv("OPENAI_MODEL") or values.get("model-name") or values.get("model", "qwen4-35b-a3b"),
    )


def api(title, **kwargs):
    app = FastAPI(title=title, **kwargs)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"])

    @app.middleware("http")
    async def local_only(request: Request, call_next):
        origin = request.headers.get("origin")
        if (
            request.method not in ("GET", "HEAD")
            and origin
            and origin != str(request.base_url).rstrip("/")
        ):
            return JSONResponse({"detail": "仅允许本机同源请求"}, status_code=403)
        return await call_next(request)

    @app.get("/api/health")
    def health():
        return {"ready": bool(config()[1]), "service": title}

    return app


async def call(route, payload):
    url, key, _ = config()
    if not key:
        raise HTTPException(503, "未配置模型密钥，请检查仓库外的 apikey.txt 或环境变量")
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(65, connect=10)) as client:
            r = await client.post(url + route, headers={"Authorization": "Bearer " + key}, json=payload)
            r.raise_for_status()
            return r.json()
    except httpx.HTTPStatusError as exc:
        code = exc.response.status_code
        message = {401: "模型认证失败", 403: "当前模型权限不足", 429: "模型限流或额度不足"}.get(
            code, "模型服务暂不可用"
        )
        raise HTTPException(502, f"{message} ({code})") from None
    except (httpx.HTTPError, ValueError):
        raise HTTPException(502, "云端连接失败，请检查网络后重试") from None


async def chat(system, question, *, tool=None, limit=700, structured=False):
    payload = {
        "model": config()[2],
        "enable_thinking": False,
        "temperature": 0.15,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": question}],
        "max_tokens": limit,
    }
    if tool:
        payload.update(
            tools=[{"type": "function", "function": tool}],
            tool_choice={"type": "function", "function": {"name": tool["name"]}},
        )
    elif structured:
        payload["response_format"] = {"type": "json_object"}
    result = await call("/chat/completions", payload)
    try:
        msg = result["choices"][0]["message"]
        if tool:
            fn = msg["tool_calls"][0]["function"]
            if fn["name"] != tool["name"]:
                raise ValueError
            text = json.loads(fn["arguments"])
        elif structured:
            text = json.loads(msg["content"])
        else:
            text = msg["content"].strip()
        if not text:
            raise ValueError
        return text, result.get("usage", {})
    except (KeyError, IndexError, TypeError, AttributeError, ValueError):
        raise HTTPException(502, "未取得有效的模型结果，请重试") from None


def serve(app, port):
    if not (ROOT / "dist-local/index.html").exists():
        raise SystemExit("Build the local UI first: npm run build -- --mode localai")
    app.mount("/", StaticFiles(directory=ROOT / "dist-local", html=True), name="ui")
    if not os.getenv("NO_BROWSER"):
        Timer(1.4, webbrowser.open, args=(f"http://127.0.0.1:{port}/",)).start()
    uvicorn.run(app, host="127.0.0.1", port=port, access_log=False)
