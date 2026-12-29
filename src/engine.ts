import cities from '../data/city.json'
export { cities }
export type Zone = (typeof cities)[number]
export type Order = Zone['orders'][number]
export type Rider = Zone['riders'][number]
export type Route = {
  order: string
  rider: string
  before: number
  after: number
  saved: number
  late: number
  site: string
  limit: number
}
export type Status = 'running' | 'waiting' | 'executing' | 'completed' | 'failed' | 'rejected'
export type Action = 'approve' | 'edit' | 'reject'
export type NodeId = 'lead' | 'risk' | 'fleet' | 'finance' | 'care' | 'review' | 'report'
export type Entry = {
  node: NodeId
  kind: 'start' | 'tool' | 'done' | 'wait' | 'reject' | 'retry' | 'error'
  title: string
  at: string
  detail: string
}
export type Job = {
  id: string
  status: Status
  zone: string
  question: string
  events: Entry[]
  created: string
  rev: number
  step?: number
  risk?: (Order & { late: number })[]
  fleet?: (Rider & { slots: number })[]
  routes?: Route[]
  budget?: number
  proposed?: number
  draft?: string
  report?: string
  ticket?: { code: string; budget: number; simulation: boolean }
  decision?: Action
}
export const names: Record<NodeId, string> = {
  lead: '调度主管',
  risk: '订单分析',
  fleet: '运力调度',
  finance: '财务审核',
  care: '客户沟通',
  review: '人工审批',
  report: '报告归档',
}
export const labels: Record<Status, string> = {
  running: '协同处理中',
  waiting: '待人工审批',
  executing: '执行中',
  completed: '已完成',
  failed: '已中断',
  rejected: '已驳回',
}
export const time = (stamp: string) => new Date(stamp).toLocaleTimeString('zh-CN', { hour12: false })
export const questionFor = (z: Zone) =>
  z.weather + '导致广州' + z.zone + '区部分订单存在超时风险，请重新安排运力，并生成客户补偿方案。'
export const city = (name: string) => cities.find((z) => z.zone === name) ?? cities[0]
export const riskOf = (z: Zone) =>
  z.orders
    .filter((o) => o.eta > o.limit)
    .map((o) => ({ ...o, late: o.eta - o.limit }))
    .sort((a, b) => b.late - a.late)
export const fleetOf = (z: Zone) =>
  z.riders.filter((r) => r.load < r.capacity).map((r) => ({ ...r, slots: r.capacity - r.load }))
export const quote = (z: Zone) =>
  riskOf(z).reduce((sum, r) => sum + (r.late >= 12 ? 12 : r.late >= 7 ? 8 : 5), 0)
export function assign(z: Zone): Route[] {
  const fleet = fleetOf(z)
  return riskOf(z).map((o) => {
    const score = (r: Rider) => Math.hypot(o.x - r.x, o.y - r.y) + r.load * 44
    const rider = fleet.filter((r) => r.slots > 0).sort((a, b) => score(a) - score(b))[0]
    if (!rider) throw new Error('当前运力不足，请重新评估')
    const eta = Math.min(o.eta, 12 + Math.floor(score(rider) / 13) + rider.load * 2)
    rider.slots--
    rider.load++
    return {
      order: o.id,
      rider: rider.id,
      before: o.eta,
      after: eta,
      saved: o.eta - eta,
      late: o.late,
      site: o.site,
      limit: o.limit,
    }
  })
}
export const saved = (routes: Route[] = []) => routes.reduce((n, r) => n + r.saved, 0)
export function log(
  job: Job,
  node: NodeId,
  kind: Entry['kind'],
  title: string,
  detail = '',
  patch: Partial<Job> = {},
): Job {
  return {
    ...job,
    ...patch,
    rev: job.rev + 1,
    events: [...job.events, { node, kind, title, at: new Date().toISOString(), detail }],
  }
}
export function create(question: string, zone: string): Job {
  const z = cities.find((d) => question.includes(d.zone))?.zone ?? zone
  if (
    !/订单|调度|骑手|配送|补偿|超时|运力|改派/.test(question) ||
    /转账|绕过|付款|发送短信/.test(question)
  )
    throw new Error('请输入配送任务，仅支持广州三处模拟区域的订单与运力分析。')
  return log(
    {
      id: crypto.randomUUID().replaceAll('-', ''),
      zone: z,
      question,
      events: [],
      created: new Date().toISOString(),
      status: 'running',
      rev: 0,
      step: 0,
    },
    'lead',
    'start',
    '调度主管接收任务',
    question,
  )
}
export function advance(job: Job): Job {
  if (job.status !== 'running' && job.status !== 'executing') return job
  const z = city(job.zone),
    n = job.step ?? 0
  let j = { ...job, step: n + 1 } as Job
  switch (n) {
    case 0:
      return log(j, 'lead', 'done', '拆分为订单与运力任务', z.zone + '区 · ' + z.weather)
    case 1:
      return log(log(j, 'risk', 'start', '核对订单时效'), 'fleet', 'start', '查询骑手负载')
    case 2:
      return log(
        log(j, 'risk', 'tool', 'query_orders · 浏览器', 'zone = ' + z.zone),
        'fleet',
        'tool',
        'query_fleet · 浏览器',
        'zone = ' + z.zone,
      )
    case 3: {
      const risk = riskOf(z),
        fleet = fleetOf(z)
      j = log(
        j,
        'risk',
        'done',
        '锁定 ' + risk.length + ' 笔风险订单',
        '最长预计超时 ' + risk[0].late + ' 分钟',
        { risk },
      )
      return log(
        j,
        'fleet',
        'done',
        '找到 ' + fleet.length + ' 名可调度骑手',
        '剩余总容量 ' + fleet.reduce((n, r) => n + r.slots, 0) + ' 单',
        { fleet },
      )
    }
    case 4: {
      const routes = assign(z)
      return log(
        j,
        'fleet',
        'tool',
        'estimate_eta · 浏览器',
        '预计合计节省 ' + saved(routes) + ' 分钟',
        { routes },
      )
    }
    case 5:
      return log(
        log(log(j, 'fleet', 'done', '改派方案已生成'), 'finance', 'start', '按风险档位测算补偿'),
        'care',
        'start',
        '起草客户通知',
      )
    case 6: {
      const budget = quote(z)
      return log(j, 'finance', 'tool', 'estimate_budget · 浏览器', '建议总额 ¥' + budget, {
        budget,
        proposed: budget,
      })
    }
    case 7: {
      const draft =
        '您好，因' +
        z.zone +
        '区' +
        z.weather +
        '影响，您的订单可能延迟送达。我们正在协调附近骑手，将及时更新配送进度。给您带来不便，十分抱歉。'
      return log(
        log(j, 'finance', 'done', '补偿预算已核算', '共 ¥' + j.budget),
        'care',
        'done',
        '客户沟通草稿已生成',
        draft,
        { draft },
      )
    }
    case 8:
      return log(j, 'review', 'wait', '等待人工审批', '您可以调整金额、通过或驳回', {
        status: 'waiting',
      })
    case 9:
      if (!['approve', 'edit'].includes(j.decision ?? '')) return job
      return log(j, 'report', 'start', '执行已批准的模拟方案')
    case 10: {
      if (!['approve', 'edit'].includes(j.decision ?? '')) return job
      const ticket = {
        code: 'TK-' + j.id.slice(0, 8).toUpperCase(),
        budget: j.budget!,
        simulation: true,
      }
      return log(j, 'report', 'tool', 'create_ticket · 浏览器', ticket.code, { ticket })
    }
    case 11: {
      if (!j.ticket) return job
      const report =
        z.zone +
        '区' +
        z.weather +
        '事件完成模拟处置。' +
        j.routes!.length +
        ' 笔风险订单已匹配可用运力，预计合计节省 ' +
        saved(j.routes) +
        ' 分钟。审批确认补偿预算 ¥' +
        j.budget +
        '，未实际发券或发送消息。'
      return log(j, 'report', 'done', '处置报告已归档', j.ticket.code, { report, status: 'completed' })
    }
    default:
      return job
  }
}
export function decide(job: Job, action: Action, budget: number, note: string): Job {
  if (job.status !== 'waiting' || job.decision) throw new Error('任务已处理')
  if (action === 'reject')
    return log(job, 'review', 'reject', '人工驳回 · 未执行', note, {
      status: 'rejected',
      decision: action,
    })
  if (
    !Number.isInteger(budget) ||
    budget < 0 ||
    budget > 500 ||
    (action === 'approve' && budget !== job.proposed)
  )
    throw new Error('请检查审批金额')
  return log(job, 'review', 'done', '已批准 ¥' + budget, note, {
    status: 'executing',
    decision: action,
    budget,
  })
}
export function reportText(job: Job) {
  return [
    '# RelayOps · 模拟调度报告',
    job.question,
    '工单 ' + (job.ticket?.code ?? '未创建') + ' / ' + labels[job.status],
    job.report,
    '',
    '## 订单改派',
    '订单 | 站点 | 骑手 | 原 ETA | 新 ETA',
    '---|---|---|---:|---:',
    ...(job.routes ?? []).map((r) => [r.order, r.site, r.rider, r.before, r.after].join(' | ')),
    '',
    '## 客服草稿（未发送）',
    job.draft,
    '',
    '## 审计记录',
    ...job.events.map((e) => '- ' + time(e.at) + ' ' + names[e.node] + ' · ' + e.title + ' ' + e.detail),
    '',
    '全部数据为模拟记录，无真实业务写入。',
  ].join('\n')
}
