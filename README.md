# RelayOps · 驿令

**一场暴雨、七笔风险订单、一次必须由人决定的费用审批。**

[打开广州调度台](https://followthetimes.github.io/relayops-ai/) · [查看模拟数据](data/city.json) · [查看 LangGraph 工作流](backend/workflow.py)

[![驿令城市配送调度台，实时路线、协作节点与审计记录](docs/cover.png)](https://followthetimes.github.io/relayops-ai/)

任务从一句自然语言指令开始。六个智能体分两轮并行工作，人工审批决定是否落单。订单、骑手、时间、路网和所有金额均为模拟数据。系统不转账、不向真实骑手派单、不发送客户消息。

## 90 秒演示

| 时间 | 操作 | 现场核对 |
|---|---|---|
| 0–15 秒 | 保留「天河区 · 暴雨」的默认指令，点「启动协同」 | 调度主管识别场景，订单和运力节点同时运行 |
| 15–30 秒 | 观察地图和日志，点一笔风险订单 | 7 笔订单重新分配，预计合计节省 117 分钟。这个数字是各单的时间差之和 |
| 30–45 秒 | 等待审批，刷新页面 | 同一任务恢复到待审状态，费用建议仍为 ¥62 |
| 45–65 秒 | 打开「审核方案」，改为 ¥50，点「修改并批准」 | 地图和流程同步更新，记录核准金额，仅创建一个模拟工单 |
| 65–90 秒 | 打开「查看报告」和「全部日志」 | 查看工单号、逐单时效、客服草稿、工具参数和审批记录，下载 Markdown |

![实录，订单和运力并行分析、改派、修改补偿并生成报告](docs/demo.gif)

## 两种执行环境

| 场景 | GitHub Pages · 演示模式 | 本机 AI |
|---|---|---|
| 指令理解 | 中文场景规则 | 千问工具调用与分角色生成 |
| 调度过程 | TypeScript 状态机，浏览器计算和定时推进 | LangGraph 并行分支、审批中断和恢复 |
| 工具与记录 | 本地函数和浏览器存储，无云端请求 | MCP stdio 工具服务、SQLite 检查点与审计表 |
| 前端 | React Flow、交互式 SVG、动态路线 | 同一界面，通过 SSE 更新任务快照 |

公开版可切换天河暴雨、海珠晚高峰和越秀拥堵。浏览器保存的任务只在当前站点和浏览器配置中可恢复。本机版可在审批时关闭并重启 Python 服务。中途失败可重试原任务，驳回后可重新发起。右上角重置会清除当前演示环境中的任务、审计与模拟工单。

## 谁可以创建工单

```mermaid
flowchart TD
    A[调度主管] --> B[订单分析]
    A --> C[运力调度]
    B --> D[汇合并计算新时效]
    C --> D
    D --> E[财务审核]
    D --> F[客服草稿]
    E --> G{人工审批}
    F --> G
    G -->|驳回| H[终止并记入审计]
    G -->|通过或改额| I[MCP 创建模拟工单]
    I --> J[报告归档]
    K[(SQLite 检查点)] -.-> G
    J --> L[报告下载]
```

![人工审批，原始建议和修改后的核准金额](docs/approval.png)

- [调度规则](backend/skills.py) 先按预计超时分钟排序，再综合模拟坐标距离和当前负载，从仍有余量的骑手中选择候选人。补偿建议按预计超时分为 5、8、12 元三档。启发式分配仅用于解释决策过程，底图为项目生成的示意图。
- [MCP 服务](backend/tools.py) 注册 `query_orders`、`query_fleet`、`estimate_eta`、`estimate_budget` 和 `create_ticket` 五个工具。由后端通过 stdio 启动，无需另开端口。
- [执行图](backend/workflow.py) 使用 `interrupt` 暂停，收到人工决定后以 `Command(resume=...)` 恢复。工单工具会再次读取审核状态。SQLite 在事务中用任务 ID 作为唯一键，重复执行只返回已有工单。重复审批请求返回 409。
- [服务接口](backend/main.py) 通过 `POST /api/runs` 创建任务，`GET /api/runs/{id}/events` 订阅快照，`POST /api/runs/{id}/decision` 处理审批，`POST /api/runs/{id}/retry` 重试。只允许 0–500 元整数，客服文本始终为草稿。
- [后端测试](tests/test_dispatch.py) 覆盖多区域路由、并行执行、重启恢复、改额、拒绝、重试、重复提交和非法金额。[浏览器测试](e2e/relay.spec.ts) 还检查地图工作台、断点刷新、日志、导出及小屏操作。

<details>
<summary>查看审批后的报告截图</summary>

![模拟工单报告，逐单时效、核准金额与客户沟通草稿](docs/detail.png)

</details>

## 在 Windows 启动本机 AI

1. 安装 [Node.js 24](https://nodejs.org/) 和 [uv](https://docs.astral.sh/uv/)。首次启动需要联网安装锁定依赖和 Python 3.12，以后会复用缓存。无需 Docker。
2. 将 [配置示例](backend/config.example.txt) **复制到仓库外**的上一级目录，命名为 `apikey.txt`，在副本中填写自己的百炼 Key。已有同名配置时直接使用，避免覆盖。也可用 `DEMO_CONFIG` 指向个人配置文件。
3. 双击 [Start.cmd](Start.cmd)。看到服务启动后访问 [127.0.0.1:8713](http://127.0.0.1:8713/)，右上角应显示「本机 AI」。关闭启动窗口即可停止服务。

Python 进程优先读取 `OPENAI_BASE_URL`、`OPENAI_API_KEY` 和 `OPENAI_MODEL`。默认使用百炼 OpenAI 兼容接口及 `qwen4-35b-a3b`。模型请求会计费，服务端会将任务描述、模拟数据摘要和处理结果发给模型。 密钥仅在后端读取。请勿将密钥放入 `VITE_*`、源码、截图或提交记录。

<details>
<summary>命令行、测试和故障排查</summary>

在仓库根目录执行以下命令，使用 PowerShell 或终端均可。

```powershell
npm ci
uv sync --frozen --python 3.12
npm run build -- --mode localai
uv run --frozen python -m backend.main
```

仅开发公开版时运行 `npm ci` 和 `npm run dev`。生产构建分别输出到 `dist/` 与 `dist-local/`。GitHub Actions 只部署 `dist/`。

```powershell
uv run --frozen pytest -q
npm test
npm run build
npx playwright install chromium
npm run e2e
```

自动化测试使用模拟模型返回，不消耗 API 额度。要在公开站点复核浏览器用例，可在 PowerShell 先设置 `$env:E2E_BASE_URL = 'https://followthetimes.github.io/relayops-ai/'`，再执行 `npm run e2e`。

- 启动后打不开页面时，检查端口 `8713` 是否被占用，以及启动窗口是否提示缺少命令。配置就绪状态见 [health](http://127.0.0.1:8713/api/health)，接口说明见 [本机 OpenAPI](http://127.0.0.1:8713/docs)。`ready` 仅表示已读取密钥。
- 出现 401、403 或 429 时，分别检查密钥、模型权限和可用额度。本机版遇到接口异常会提示重试。公开版无需任何凭据。
- 本机 API 只监听回环地址，适用于单人演示。对公网开放前还需身份认证、权限隔离和资源限制。

</details>

[在线体验](https://followthetimes.github.io/relayops-ai/) · [构建与测试](https://github.com/FollowTheTimes/relayops-ai/actions) · [第三方组件与改造说明](THIRD_PARTY.md)
