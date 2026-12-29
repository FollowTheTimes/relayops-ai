import {
  ReactFlow,
  Handle,
  Position,
  Background,
  BackgroundVariant,
  MarkerType,
  type Node,
  type NodeProps,
  type Edge,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  Boxes,
  ClipboardCheck,
  FileCheck2,
  Headset,
  Route,
  ScanSearch,
  WalletCards,
  Check,
  LoaderCircle,
  GitFork,
} from 'lucide-react'
import { names, type Job, type NodeId } from './engine'

export const roles: Record<NodeId, { desc: string; tool: string; color: string; symbol: typeof Boxes }> =
  {
    lead: {
      desc: '理解指令，拆分任务，协调订单、运力与审批。',
      tool: 'dispatch_case',
      color: '#4be7c7',
      symbol: GitFork,
    },
    risk: {
      desc: '按承诺时限核对到达预测，优先处理超时风险最高的订单。',
      tool: 'query_orders',
      color: '#74aaff',
      symbol: ScanSearch,
    },
    fleet: {
      desc: '检查剩余载量，以距离与当前负载估算改派时效。',
      tool: 'query_fleet / estimate_eta',
      color: '#51d1ef',
      symbol: Route,
    },
    finance: {
      desc: '按延迟时间分为 5、8、12 元三档。最终金额由人工决定。',
      tool: 'estimate_budget',
      color: '#c4a2ff',
      symbol: WalletCards,
    },
    care: {
      desc: '根据事件和调度进展撰写致歉草稿，不发送外部消息。',
      tool: 'draft_reply',
      color: '#f599cb',
      symbol: Headset,
    },
    review: {
      desc: '核对调度建议，决定通过、调整或驳回。所有业务动作均为模拟。',
      tool: 'interrupt / resume',
      color: '#ffb36c',
      symbol: ClipboardCheck,
    },
    report: {
      desc: '审批通过后创建唯一模拟工单，汇总处置结果和审计链。',
      tool: 'create_ticket',
      color: '#60d8bd',
      symbol: FileCheck2,
    },
  }
type GraphNode = Node<{ name: NodeId; state: string; onOpen: () => void }, 'agent'>
const positions: Record<NodeId, number[]> = {
  lead: [100, 0],
  risk: [0, 78],
  fleet: [200, 78],
  finance: [0, 156],
  care: [200, 156],
  review: [100, 234],
  report: [100, 312],
}
const links: [NodeId, NodeId][] = [
  ['lead', 'risk'],
  ['lead', 'fleet'],
  ['risk', 'finance'],
  ['fleet', 'care'],
  ['finance', 'review'],
  ['care', 'review'],
  ['review', 'report'],
]
export function nodeState(id: NodeId, job?: Job) {
  const events = job?.events.filter((e) => e.node === id) ?? []
  if (job?.status === 'failed' && events.at(-1)?.kind === 'error') return 'failed'
  if (job?.status === 'rejected' && id === 'review') return 'failed'
  if (events.some((e) => e.kind === 'done')) return 'done'
  if (job?.status === 'waiting' && id === 'review') return 'waiting'
  if (events.length) return 'active'
  return 'idle'
}
function Agent({ data }: NodeProps<GraphNode>) {
  const role = roles[data.name],
    Icon = role.symbol
  return (
    <>
      <Handle type="target" position={Position.Top} />
      <button
        className={'agentnode ' + data.state}
        style={{ '--tint': role.color } as React.CSSProperties}
        onClick={data.onOpen}
      >
        <span>
          <Icon size={18} />
        </span>
        <b>{names[data.name]}</b>
        {data.state === 'done' ? (
          <Check size={16} />
        ) : data.state === 'active' ? (
          <LoaderCircle className="spin" size={14} />
        ) : (
          <i />
        )}
      </button>
      <Handle type="source" position={Position.Bottom} />
    </>
  )
}
const types = { agent: Agent }
export default function Network({ job, open }: { job?: Job; open: (n: NodeId) => void }) {
  const nodes: GraphNode[] = (Object.keys(positions) as NodeId[]).map((id) => ({
    id,
    type: 'agent',
    position: { x: positions[id][0], y: positions[id][1] },
    width: 154,
    height: 48,
    data: { state: nodeState(id, job), name: id, onOpen: () => open(id) },
  }))
  const edges: Edge[] = links.map(([a, b]) => {
    const on = nodeState(a, job) === 'done',
      color = on ? '#38d9b3' : '#3b5369'
    return {
      id: a + b,
      source: a,
      target: b,
      type: 'smoothstep',
      animated: on && nodeState(b, job) !== 'done',
      style: { stroke: color, strokeWidth: 1.6 },
      markerEnd: { type: MarkerType.ArrowClosed, color, width: 13, height: 13 },
    }
  })
  return (
    <div className="graph">
      <ReactFlow
        nodeTypes={types}
        nodes={nodes}
        edges={edges}
        fitView
        fitViewOptions={{ padding: 0.065 }}
        nodesConnectable={false}
        nodesDraggable={false}
        elementsSelectable={false}
        zoomOnScroll={false}
        zoomOnDoubleClick={false}
        panOnDrag={false}
        panOnScroll={false}
        preventScrolling={false}
        zoomOnPinch={false}
        minZoom={0.4}
        maxZoom={1.8}
      >
        <Background color="#273b50" variant={BackgroundVariant.Dots} gap={18} size={1} />
      </ReactFlow>
    </div>
  )
}
