import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  Download,
  FileCheck,
  FileClock,
  GitFork,
  LoaderCircle,
  Package,
  PanelTop,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  UsersRound,
  Workflow,
  X,
  ZoomIn,
} from 'lucide-react'
import { live, request, exportFile, Sheet, Connectivity, loadState, saveState } from './ui'
import {
  advance,
  cities,
  city,
  create,
  decide,
  fleetOf,
  labels,
  names,
  questionFor,
  reportText,
  riskOf,
  saved,
  time,
  type Action,
  type Entry,
  type Job,
  type NodeId,
  type Zone,
} from './engine'
import { CityMap } from './CityMap'
import Network, { roles, nodeState } from './Network'
import '@fontsource-variable/space-grotesk/index.css'
import './style.css'

const storeKey = 'relay-ops-v1'
const active = (job?: Job) => job?.status === 'running' || job?.status === 'executing'
const tags = { done: '已完成', active: '执行中', waiting: '待审批', idle: '待命', failed: '已停止' }
const nodeList = Object.keys(names) as NodeId[]
function Events({ entries, details = false }: { entries: Entry[]; details?: boolean }) {
  return (
    <div className={'events ' + (details ? 'full' : '')}>
      {[...entries].reverse().map((e, i) => (
        <div className={'logline ' + e.kind} key={entries.length - i}>
          <time className="mono">{time(e.at)}</time>
          <i />
          <span>{names[e.node]}</span>
          <div>
            <b>{e.title}</b>
            {e.detail && <small>{e.detail}</small>}
          </div>
        </div>
      ))}
    </div>
  )
}
function App() {
  const [jobs, store] = useState<Job[]>(() => (live ? [] : loadState(storeKey, [])))
  const [zone, setZone] = useState(jobs[0]?.zone ?? '天河'),
    [id, setId] = useState(jobs[0]?.id ?? '')
  const [q, edit] = useState(questionFor(city(zone))),
    [modal, show] = useState(''),
    [error, warn] = useState('')
  const [pending, wait] = useState(false),
    [node, selectNode] = useState<NodeId>('lead')
  const [budget, change] = useState(''),
    [comment, note] = useState('')
  const [connected, link] = useState(!live)
  const [now, tick] = useState(new Date())
  const [detail, setDetail] = useState<'orders' | 'riders' | 'routes'>('orders')
  const [expanded, enlarge] = useState(false)
  const job = jobs.find((j) => j.id === id)
  const isActive = active(job)
  const locked = jobs.some(active) || pending
  const z = city(job?.zone ?? zone),
    risk = riskOf(z),
    fleet = fleetOf(z)
  const done = job?.status === 'completed',
    waiting = job?.status === 'waiting'
  const showRoutes = job?.routes && job?.status !== 'rejected'
  const reviews = jobs.filter((job) => job.status === 'waiting')
  const openNode = (n: NodeId) => {
    selectNode(n)
    show('node')
  }
  const put = (next: Job) =>
    store((items) => [next, ...items.filter((item) => item.id !== next.id)].slice(0, 50))
  const close = () => show('')
  const focusJob = (j: Job) => {
    setId(j.id)
    setZone(j.zone)
    edit(j.question)
    warn('')
    close()
  }
  const choose = (area: Zone) => {
    setId('')
    setZone(area.zone)
    edit(questionFor(area))
    warn('')
    close()
  }
  const details = (what: typeof detail) => {
    setDetail(what)
    show('data')
  }
  const approval = (j: Job) => {
    focusJob(j)
    change(String(j.budget))
    note('')
    show('approve')
  }
  useEffect(() => {
    const t = setInterval(() => tick(new Date()), 1000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    if (!live) return
    wait(true)
    request<Job[]>('runs')
      .then((all) => {
        store(all)
        link(true)
        if (all[0]) focusJob(all[0])
      })
      .catch(() => warn('无法连接本机调度服务，请重启后重试。'))
      .finally(() => wait(false))
  }, [])
  useEffect(() => {
    if (!live) saveState(storeKey, jobs)
  }, [jobs])
  const running = jobs.find(active)
  useEffect(() => {
    if (!running || !live) return
    const stream = new EventSource('/api/runs/' + running.id + '/events')
    stream.onmessage = (e) => {
      const j: Job = JSON.parse(e.data)
      link(true)
      put(j)
      if (!active(j)) stream.close()
    }
    stream.onerror = () => link(false)
    return () => stream.close()
  }, [running?.id])
  useEffect(() => {
    if (!running || live) return
    const timer = setTimeout(() => put(advance(running)), running.step === 4 ? 940 : 640)
    return () => clearTimeout(timer)
  }, [running])
  async function submit(text = q) {
    if (!text.trim() || locked) return
    wait(true)
    warn('')
    try {
      const j = live
        ? await request<Job>('runs', { question: text.trim(), zone: z.zone })
        : create(text.trim(), z.zone)
      put(j)
      focusJob(j)
    } catch (e) {
      warn(e instanceof Error ? e.message : '创建任务失败')
    } finally {
      wait(false)
    }
  }
  async function review(action: Action) {
    if (!waiting || pending || !job) return
    const amount = action === 'reject' ? job.proposed! : Number(budget)
    if (
      action !== 'reject' &&
      (!budget.trim() || !Number.isInteger(amount) || amount < 0 || amount > 500)
    ) {
      warn('请输入 0 至 500 的整数金额')
      return
    }
    wait(true)
    warn('')
    try {
      const next = live
        ? await request<Job>('runs/' + job.id + '/decision', { action, budget: amount, comment })
        : decide(job, action, amount, comment)
      put(next)
      close()
    } catch (e) {
      warn(e instanceof Error ? e.message : '审批失败，请重试')
    } finally {
      wait(false)
    }
  }
  async function retry() {
    if (!job || locked) return
    wait(true)
    warn('')
    try {
      if (live) put(await request<Job>('runs/' + job.id + '/retry', {}))
      else put(create(job.question, job.zone))
    } catch {
      warn('恢复任务失败，请检查服务后重试')
    } finally {
      wait(false)
    }
  }
  async function reset() {
    if (locked) return
    wait(true)
    try {
      if (live) await request('reset', {})
      store([])
      choose(cities[0])
      enlarge(false)
      link(true)
    } catch {
      warn('暂时无法重置，请检查服务或等待运行结束。')
      close()
    } finally {
      wait(false)
    }
  }
  const currentLabel = job ? labels[job.status] : '等待调度'
  const taskProgress = job ? nodeList.filter((n) => nodeState(n, job) === 'done').length : 0
  const busy = locked || waiting
  const showReport = () => show('report')
  const openOrders = () => details('orders')
  const act = waiting
    ? () => approval(job!)
    : done
      ? showReport
      : job?.status === 'failed'
        ? retry
        : () => submit()
  const actLabel = waiting
    ? '审核方案'
    : done
      ? '查看报告'
      : job?.status === 'failed'
        ? '恢复任务'
        : job?.status === 'rejected'
          ? '重新发起'
          : isActive
            ? '智能体协同中'
            : '启动协同'
  const showHistory = () => show('history')
  const summary = job?.events.at(-1)
  const canNew = !locked && !waiting
  const onDraft = (value: string) => {
    edit(value)
    if (job && !active(job) && !waiting) {
      setId('')
      setZone(z.zone)
    }
  }
  return (
    <>
      <Connectivity />
      <header className="mast">
        <button
          className="brand"
          aria-label="返回调度台"
          onClick={() => {
            enlarge(false)
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
        >
          <img src="./mark.svg" />
          <strong>RelayOps</strong>
          <span>驿令</span>
        </button>
        <nav>
          <button
            className="current"
            onClick={() => {
              close()
              enlarge(false)
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
          >
            <PanelTop />
            实时调度
          </button>
          <button onClick={() => show('agents')}>
            <GitFork />
            智能体
          </button>
          <button onClick={() => show('reviews')}>
            <ShieldCheck />
            审批中心{!!reviews.length && <i>{reviews.length}</i>}
          </button>
          <button onClick={showHistory}>
            <FileClock />
            任务审计
          </button>
        </nav>
        <div className="controls">
          <span className="badge">
            <i />
            {live ? '本机 AI' : '演示模式'}
          </span>
          <button onClick={() => show('reset')} aria-label="重置演示" title="重置演示" disabled={locked}>
            <RotateCcw />
          </button>
          <button onClick={() => show('help')} aria-label="使用指南" title="使用指南">
            <CircleHelp />
          </button>
        </div>
      </header>
      <main>
        <div className="heading">
          <div>
            <h1>城市配送调度台</h1>
            <span className="version">GZ / {String(cities.indexOf(z) + 1).padStart(2, '0')}</span>
          </div>
          <div className="clock">
            <span>
              <i />
              {live ? (connected ? '服务已连接' : '重连中') : '模拟数据'}
            </span>
            <time className="mono">{now.toLocaleTimeString('zh-CN', { hour12: false })}</time>
          </div>
        </div>
        <section className="command">
          <div className="command-icon">
            <Sparkles size={19} />
          </div>
          <input
            maxLength={350}
            aria-label="调度指令"
            disabled={busy}
            value={q}
            onChange={(e) => onDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && canNew) submit()
            }}
            placeholder="描述需要处理的配送异常…"
          />
          {!isActive && !waiting && (
            <button
              className="examples"
              aria-label="选择任务样例"
              title="选择任务样例"
              onClick={() => show('examples')}
            >
              场景
              <ChevronDown size={14} />
            </button>
          )}
          <button
            className={'main-action ' + (waiting ? 'orange' : '')}
            disabled={pending || isActive || !q.trim()}
            onClick={act}
          >
            {isActive ? (
              <LoaderCircle size={16} className="spin" />
            ) : waiting ? (
              <ShieldCheck size={17} />
            ) : done ? (
              <FileCheck size={16} />
            ) : (
              <Play fill="currentColor" size={14} />
            )}
            {actLabel}
          </button>
        </section>
        {(error || !connected) && !modal && (
          <div className="err" role="alert">
            {error || '连接中断，正在重连。已提交的指令无需再次发送。'}
          </div>
        )}
        <div className="desk">
          <section className={'map-panel panel ' + (expanded ? 'map-full' : '')}>
            <div className="metrics">
              <button onClick={openOrders}>
                <span>
                  <Package size={15} />
                  监控订单
                </span>
                <b>
                  {z.orders.length}
                  <em>笔</em>
                </b>
              </button>
              <button onClick={openOrders}>
                <span>
                  <AlertTriangle size={15} />
                  超时风险
                </span>
                <b className="danger">
                  {done ? job.routes!.filter((r) => r.after > r.limit).length : risk.length}
                  <em>笔</em>
                </b>
              </button>
              <button onClick={() => details('riders')}>
                <span>
                  <UsersRound size={15} />
                  可用骑手
                </span>
                <b>
                  {done
                    ? fleet.filter((r) => r.slots > job.routes!.filter((p) => p.rider === r.id).length)
                        .length
                    : fleet.length}
                  <em>名</em>
                </b>
              </button>
              <button onClick={() => details('routes')}>
                <span>
                  <Clock3 size={15} />
                  {showRoutes ? '预计节省' : '最大超时'}
                </span>
                <b className={showRoutes ? 'green' : ''}>
                  {showRoutes ? saved(job?.routes) : risk[0].late}
                  <em>分钟</em>
                </b>
              </button>
              <button
                className="expand"
                title="扩展地图"
                aria-label="扩展地图"
                onClick={() => enlarge(!expanded)}
              >
                {expanded ? <X size={18} /> : <ZoomIn size={18} />}
              </button>
            </div>
            <CityMap z={z} job={job} choose={choose} showOrders={openOrders} allowChange={canNew} />
          </section>
          <section className="panel team">
            <div className="bar">
              <h2>
                <Workflow />
                智能体协同
              </h2>
              <span className="progress mono">{taskProgress} / 7</span>
            </div>
            <Network job={job} open={openNode} />
            <div className={'runstate ' + (job?.status ?? '')}>
              <div>
                <b>
                  <i />
                  {currentLabel}
                </b>
                <span>{summary?.title ?? '6 个智能体 · 1 个人工检查点'}</span>
              </div>
              {waiting ? (
                <button onClick={() => approval(job!)}>
                  去审批
                  <ArrowRight size={14} />
                </button>
              ) : done ? (
                <button onClick={showReport}>
                  看报告
                  <ArrowRight size={14} />
                </button>
              ) : (
                <button onClick={() => show('agents')}>
                  详情
                  <ChevronRight size={14} />
                </button>
              )}
            </div>
          </section>
          <section className="panel timeline">
            <div className="bar">
              <h2>
                <Activity />
                执行日志
              </h2>
              <button onClick={() => show('events')}>
                全部日志
                <ChevronRight size={14} />
              </button>
            </div>
            {job ? (
              <Events entries={job.events} />
            ) : (
              <div className="readylog">
                <div>
                  <span className="mono">01</span>
                  <Check size={14} />
                  已载入{z.zone}区的订单与运力快照
                  <button onClick={openOrders}>
                    查看订单
                    <ArrowUpRight size={12} />
                  </button>
                </div>
                <div>
                  <span className="mono">02</span>
                  <AlertTriangle size={14} />
                  {z.weather}影响 {risk.length} 笔订单，等待启动协同
                </div>
              </div>
            )}
          </section>
          <section className="panel task-box">
            <div className="bar">
              <h2>
                <ShieldCheck />
                审批与交付
              </h2>
              <button onClick={showHistory}>
                任务历史
                <ChevronRight size={14} />
              </button>
            </div>
            {waiting ? (
              <button className="taskresult" onClick={() => approval(job!)}>
                <span>
                  补偿预算待审核 <strong>¥{job?.budget}</strong>
                </span>
                <ArrowRight size={18} />
              </button>
            ) : done ? (
              <button className="taskresult" onClick={showReport}>
                <span>
                  工单已归档 <strong>{job?.ticket?.code}</strong>
                </span>
                <ArrowUpRight size={16} />
              </button>
            ) : (
              <div className="emptytask">
                <span>
                  <ShieldCheck size={21} />
                </span>
                <p>
                  {job?.status === 'failed'
                    ? summary?.detail
                    : job?.status === 'rejected'
                      ? '方案已驳回，未创建工单。可修改指令后重新发起。'
                      : isActive
                        ? '等待协作节点返回，执行状态会自动更新。'
                        : '改派与补偿方案需人工确认。业务操作仅在模拟环境执行。'}
                </p>
              </div>
            )}
          </section>
        </div>
        <footer>
          <span>{live ? 'LangGraph · MCP · SQLite' : '浏览器工作流 · 模拟订单与路线'}</span>
          <span>无实际付款或消息发送</span>
        </footer>
      </main>

      {modal === 'examples' && (
        <Sheet title="选择模拟场景" onClose={close}>
          {cities.map((area) => (
            <button className="case" key={area.zone} onClick={() => choose(area)}>
              <span>
                <b>
                  {area.zone}区 · {area.weather}
                </b>
                <small>{questionFor(area)}</small>
              </span>
              <ArrowUpRight size={18} />
            </button>
          ))}
        </Sheet>
      )}
      {modal === 'agents' && (
        <Sheet title="智能体与审批节点" onClose={close}>
          <div className="agent-list">
            {nodeList.map((n) => {
              const Icon = roles[n].symbol
              return (
                <button className="case" key={n} onClick={() => openNode(n)}>
                  <Icon color={roles[n].color} size={22} />
                  <span>
                    <b>
                      {names[n]} · {tags[nodeState(n, job)]}
                    </b>
                    <small>{roles[n].desc}</small>
                  </span>
                  <ChevronRight size={16} />
                </button>
              )
            })}
          </div>
        </Sheet>
      )}
      {modal === 'node' && (
        <Sheet title={names[node] + ' · ' + tags[nodeState(node, job)]} onClose={close}>
          <p className="hint">{roles[node].desc}</p>
          <div className="toolname mono">{roles[node].tool}</div>
          <Events entries={job?.events.filter((e) => e.node === node) ?? []} details />
          {node === 'review' && waiting && (
            <button className="main-action" onClick={() => approval(job!)}>
              进入审批
            </button>
          )}
          {node === 'care' && job?.draft && <p className="quote">{job.draft}</p>}
          {node === 'report' && done && (
            <button className="main-action" onClick={showReport}>
              打开报告
            </button>
          )}
          {!job && <p className="hint">启动协同后可查看该节点的实际执行记录。</p>}
        </Sheet>
      )}
      {modal === 'data' && (
        <Sheet title={z.zone + '区 · 订单与运力'} wide onClose={close}>
          <div className="tabs">
            {(['orders', 'riders', 'routes'] as const).map((d, i) => (
              <button key={d} className={d === detail ? 'chosen' : ''} onClick={() => setDetail(d)}>
                {['订单明细', '骑手负载', '改派方案'][i]}
              </button>
            ))}
          </div>
          <div className="tablewrap">
            {detail === 'orders' && (
              <table>
                <thead>
                  <tr>
                    <th>订单编号</th>
                    <th>配送站点</th>
                    <th>承诺时效</th>
                    <th>原预计</th>
                    <th>初始风险</th>
                    <th>改派预计</th>
                  </tr>
                </thead>
                <tbody>
                  {z.orders.map((o) => (
                    <tr key={o.id}>
                      <td className="mono">{o.id}</td>
                      <td>{o.site}</td>
                      <td>{o.limit} 分钟</td>
                      <td>{o.eta} 分钟</td>
                      <td className={o.eta > o.limit ? 'danger' : 'green'}>
                        {o.eta > o.limit ? '超时 ' + (o.eta - o.limit) + ' 分钟' : '正常'}
                      </td>
                      <td>{job?.routes?.find((r) => r.order === o.id)?.after ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {detail === 'riders' && (
              <table>
                <thead>
                  <tr>
                    <th>骑手编号</th>
                    <th>当前载量</th>
                    <th>上限</th>
                    <th>建议新增</th>
                  </tr>
                </thead>
                <tbody>
                  {z.riders.map((r) => (
                    <tr key={r.id}>
                      <td className="mono">{r.id}</td>
                      <td>{r.load} 单</td>
                      <td>{r.capacity} 单</td>
                      <td>{job?.routes?.filter((row) => row.rider === r.id).length ?? 0} 单</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {detail === 'routes' &&
              (job?.routes ? (
                <RouteTable job={job} />
              ) : (
                <p className="hint">
                  尚无改派方案。启动协同后，运力调度智能体将核算每笔订单的改派时效。
                </p>
              ))}
          </div>
        </Sheet>
      )}
      {modal === 'approve' && job && (
        <Sheet
          title="人工审批 · 模拟改派与补偿"
          onClose={() => {
            warn('')
            close()
          }}
        >
          <div className="approval-stats">
            <span>
              风险订单<b>{job.risk?.length} 笔</b>
            </span>
            <span>
              预计合计节省<b>{saved(job.routes)} 分钟</b>
            </span>
            <span>
              建议预算<b>¥{job.proposed}</b>
            </span>
          </div>
          <details>
            <summary>核对改派明细与预算规则</summary>
            <div className="tablewrap">
              <RouteTable job={job} />
            </div>
            <p className="hint">
              按原定风险计算，每单预计超时 12 分钟及以上补偿 12 元，7 至 11 分钟补偿 8 元，其余风险单补偿
              5 元。
            </p>
          </details>
          <label className="field">
            核准补偿总额（元）
            <input
              aria-label="核准补偿总额"
              type="number"
              min={0}
              max={500}
              value={budget}
              onChange={(e) => change(e.target.value)}
            />
          </label>
          <label className="field">
            审批备注
            <input
              placeholder="可选，随操作写入审计日志"
              maxLength={180}
              value={comment}
              onChange={(e) => note(e.target.value)}
            />
          </label>
          <div className="quote">
            <b>客服草稿 · 未发送</b>
            {job.draft}
          </div>
          <p className="hint">仅写入一张模拟工单。不会转账、发券或联系真实客户。</p>
          {error && (
            <p role="alert" className="err">
              {error}
            </p>
          )}
          <div className="actions">
            <button className="outline danger" disabled={pending} onClick={() => review('reject')}>
              驳回方案
            </button>
            <button
              className="main-action"
              disabled={pending}
              onClick={() => review(Number(budget) === job.proposed ? 'approve' : 'edit')}
            >
              <Check size={16} />
              {Number(budget) === job.proposed ? '批准并执行' : '修改并批准'}
            </button>
          </div>
        </Sheet>
      )}
      {modal === 'report' && job && (
        <Sheet title="处置报告 · 模拟工单" wide onClose={close}>
          <div className="reporthead">
            <span className="mono">{job.ticket?.code}</span>
            <span>核准预算 ¥{job.budget}</span>
          </div>
          <p className="hint">{job.report}</p>
          <div className="tablewrap">
            <RouteTable job={job} />
          </div>
          <div className="quote">
            <b>客服草稿 · 未发送</b>
            {job.draft}
          </div>
          <div className="actions">
            <button className="outline" onClick={() => choose(z)}>
              新建任务
            </button>
            <button
              className="main-action"
              onClick={() => exportFile('RelayOps-' + job.ticket?.code + '.md', reportText(job))}
            >
              <Download size={16} />
              下载报告
            </button>
          </div>
        </Sheet>
      )}
      {(modal === 'reviews' || modal === 'history') && (
        <Sheet title={modal === 'reviews' ? '审批中心' : '任务与审计'} onClose={close}>
          {!(modal === 'reviews' ? reviews : jobs).length && (
            <p className="hint">
              {modal === 'reviews' ? '暂无待审批任务。' : '启动任务后，这里会保留执行历史。'}
            </p>
          )}
          {(modal === 'reviews' ? reviews : jobs).map((item) => (
            <button
              className="case"
              key={item.id}
              disabled={locked && job?.id !== item.id}
              onClick={() => {
                if (modal === 'reviews') approval(item)
                else {
                  focusJob(item)
                  show('events')
                }
              }}
            >
              <span>
                <b>
                  {item.zone}区 · {labels[item.status]}
                </b>
                <small>{item.question}</small>
                <small className="mono">
                  {time(item.created)} / {item.ticket?.code ?? item.id.slice(0, 8).toUpperCase()}
                </small>
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
        </Sheet>
      )}
      {modal === 'events' && (
        <Sheet title="执行日志与工具记录" wide onClose={close}>
          {job ? (
            <>
              <div className="reporthead">
                <span>
                  {job.zone}区 · {labels[job.status]}
                </span>
                <span className="mono">{job.id.slice(0, 8).toUpperCase()}</span>
              </div>
              <p className="hint">{job.question}</p>
              <Events entries={job.events} details />
              {done && (
                <button className="main-action" onClick={showReport}>
                  查看处置报告
                </button>
              )}
              {waiting && (
                <button className="main-action" onClick={() => approval(job)}>
                  审核方案
                </button>
              )}
            </>
          ) : (
            <p className="hint">尚无执行记录，先创建一项调度任务。</p>
          )}
        </Sheet>
      )}
      {modal === 'help' && (
        <Sheet title="90 秒体验驿令" onClose={close}>
          <div className="intro">
            <h3>01　选择事件</h3>
            <p>通过场景菜单切换天河暴雨、海珠晚高峰和越秀拥堵。点击地图上的订单标记查看预计时效。</p>
            <h3>02　启动协同</h3>
            <p>
              查看订单分析和运力调度的并行执行。地图上青绿色线路代表新路线，节点可以点开查看工具调用。
            </p>
            <h3>03　修改并审批</h3>
            <p>审核补偿预算并追踪生成的模拟工单。试试驳回或刷新页面，待审批状态会保留。</p>
            <p>
              {live
                ? '本机版运行 LangGraph 与本机 MCP 工具，只有任务分析接入百炼。'
                : '公开版在浏览器中对模拟订单执行调度算法，使用规则生成草稿。刷新后从此浏览器继续，不消耗模型额度。'}
            </p>
          </div>
        </Sheet>
      )}
      {modal === 'reset' && (
        <Sheet title="重置演示" onClose={close}>
          <p className="hint">清除当前演示的历史任务、审批和模拟工单，恢复天河暴雨场景。</p>
          <button className="main-action" disabled={locked} onClick={reset}>
            确认重置
          </button>
        </Sheet>
      )}
    </>
  )
}
function RouteTable({ job }: { job: Job }) {
  return (
    <table>
      <thead>
        <tr>
          <th>订单 / 站点</th>
          <th>骑手</th>
          <th>原时效</th>
          <th>新时效</th>
          <th>节省</th>
        </tr>
      </thead>
      <tbody>
        {job.routes?.map((r) => (
          <tr key={r.order}>
            <td>
              {r.order} · {r.site}
            </td>
            <td>{r.rider}</td>
            <td>{r.before} 分</td>
            <td>{r.after} 分</td>
            <td className="green">{r.saved} 分</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
