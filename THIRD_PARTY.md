# 开源组件与改造记录

## 上游源码

链接固定到调研和适配时的提交。上游许可证仅适用于各自的代码与素材。

| 来源与固定版本 | 许可证 | 使用方式 |
|---|---|---|
| [Full Stack FastAPI Template](https://github.com/fastapi/full-stack-fastapi-template/blob/7578e890e346fad139e34ce8900fd6b72ef7ccb1/frontend/src/components/ui/dialog.tsx) | [MIT](licenses/full-stack-fastapi-template.txt) | 参考前后端分层及测试组织，改写对话框组合逻辑。移除示例项目的账户、容器和数据库前提。 |
| [shadcn/ui](https://github.com/shadcn-ui/ui/tree/00d00f6a6c64c5854dcfa5be1351d9f00c57383c) | [MIT](licenses/shadcn-ui.txt) | [Sheet 组件](src/ui.tsx) 采用 Radix Dialog、插槽标记、焦点管理和 Esc 关闭，重新实现本项目的布局、动效与样式。 |
| [LangGraph Interrupt Workflow](https://github.com/KomorebiLabs/langgraph-interrupt-workflow/blob/4382187d091e3c855b1f9add782a17987fc08d06/backend/approval_workflow.py) | [MIT](licenses/langgraph-interrupt-workflow.txt) | 参考审批暂停与恢复路径，在 [workflow.py](backend/workflow.py) 中加入两轮并行、SQLite 检查点、驳回分支和审批后创建工单。 |

## 运行组件与素材

- 通过 npm 引入 [React Flow](https://github.com/xyflow/xyflow)，保留图中的上游署名。Python 后端使用 FastAPI、[LangGraph](https://github.com/langchain-ai/langgraph)、SQLite 检查点和 [MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk)。
- [街区底图](public/streets.svg) 由 [生成脚本](tools/district.py) 绘制。地名帮助识别情景，所有地图坐标、路线、骑手资料和订单均为模拟内容。没有调用真实地图、支付或消息服务。

前端基于 React、Vite、Tailwind CSS、Radix UI、Motion 和 Lucide。字体来自 Fontsource，随站点本地提供。截图和 GIF 均录自本项目的公开演示构建。

- [浏览器组件和字体版权文本](public/third-party.txt) 收录软件包提供的许可证与 NOTICE。
- [package-lock.json](package-lock.json) 和 [uv.lock](uv.lock) 固定实际依赖版本、发行包与校验值。具体依赖的版权及许可条件以对应发行包为准。
- [发布工作流](.github/workflows/pages.yml) 使用固定提交的 GitHub Actions，执行锁定安装、功能测试与 Pages 发布。
