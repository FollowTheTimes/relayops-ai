import { useState, useRef, useEffect } from 'react'
import {
  CloudRain,
  Crosshair,
  MapPinned,
  Minus,
  Plus,
  CarFront,
  Layers3,
  Navigation,
  ChevronDown,
  X,
} from 'lucide-react'
import { cities, type Zone, type Job, type Order, riskOf, fleetOf } from './engine'

const majorRoads = [
  ['广州大道', 150, 220, 48],
  ['天河北路', 457, 98, -6],
  ['黄埔大道', 727, 310, 11],
  ['中山大道', 780, 158, -10],
  ['体育西路', 406, 255, 90],
  ['珠江', 577, 425, -2],
]
const zoneNames = [
  ['天河公园', '花城广场', '体育中心', '林和西', '珠江新城', '石牌', '猎德', '岗顶'],
  ['琶洲', '客村', '广州塔', '阅江路', '赤岗', '磨碟沙', '江南西', '新港东'],
  ['北京路', '东山口', '公园前', '小北', '农讲所', '淘金', '大东门', '五羊邨'],
]
const labels = [
  [826, 253],
  [353, 335],
  [393, 216],
  [259, 107],
  [482, 366],
  [596, 273],
  [722, 388],
  [687, 130],
]
const area = 'M260 153L369 78L553 64L729 120L764 212L699 338L562 397L398 362L278 312L224 219Z'
function route(x: number, y: number, tx: number, ty: number) {
  const a = (x + tx) * 0.5
  return (
    'M' +
    x +
    ' ' +
    y +
    'L' +
    a +
    ' ' +
    y +
    'L' +
    a +
    ' ' +
    (ty + (y - ty) * 0.23) +
    'L' +
    (a + (tx - a) * 0.22) +
    ' ' +
    ty +
    'L' +
    tx +
    ' ' +
    ty
  )
}
export function CityMap({
  z,
  job,
  choose,
  showOrders,
  allowChange,
}: {
  z: Zone
  job?: Job
  choose: (z: Zone) => void
  showOrders: () => void
  allowChange: boolean
}) {
  const [zoom, scale] = useState(1),
    [focus, pick] = useState<Order | null>(null),
    [zones, toggle] = useState(false),
    [routes, paint] = useState(true)
  const [offset, move] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null)
  const risk = riskOf(z),
    fleet = fleetOf(z),
    zoneIndex = cities.indexOf(z)
  const plans = job?.status === 'rejected' ? undefined : job?.routes
  const newRoutes = !!plans?.length
  const saved = plans?.reduce((n, x) => n + x.saved, 0) ?? 0
  useEffect(() => {
    pick(null)
    move({ x: 0, y: 0 })
    scale(1)
    toggle(false)
  }, [z, job?.id])
  const select = () => {
    scale(1)
    move({ x: 0, y: 0 })
    pick(null)
  }
  return (
    <div className="map">
      <svg
        className="map-svg"
        viewBox="0 0 960 530"
        preserveAspectRatio="xMidYMid slice"
        aria-label="广州模拟配送地图"
        onPointerDown={(e) => {
          if ((e.target as Element).closest('[data-pin]')) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, y: e.clientY, px: offset.x, py: offset.y }
        }}
        onPointerMove={(e) => {
          if (!drag.current) return
          const k = 1 / Math.max(e.currentTarget.clientWidth / 960, e.currentTarget.clientHeight / 530)
          const d = drag.current
          move({
            x: Math.max(-215, Math.min(215, d.px + (e.clientX - d.x) * k)),
            y: Math.max(-178, Math.min(178, d.py + (e.clientY - d.y) * k)),
          })
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <defs>
          <radialGradient id="storm">
            <stop stopColor="#fa8152" stopOpacity=".16" />
            <stop offset="1" stopColor="#ff8055" stopOpacity=".035" />
          </radialGradient>
          <radialGradient id="veil">
            <stop offset=".53" stopColor="#071523" stopOpacity="0" />
            <stop offset="1" stopColor="#05101e" stopOpacity=".56" />
          </radialGradient>
          <pattern
            id="danger"
            patternUnits="userSpaceOnUse"
            width="12"
            height="12"
            patternTransform="rotate(40)"
          >
            <path d="M0 0V12" stroke="#fc7c53" strokeWidth=".6" opacity=".24" />
          </pattern>
        </defs>
        <g
          transform={
            'translate(' +
            (480 + offset.x) +
            ' ' +
            (265 + offset.y) +
            ') scale(' +
            zoom +
            ') translate(-480 -265)'
          }
        >
          <image href="./streets.svg" x={-240} y={-200} width={1440} height={930} />
          <path
            d={area}
            fill="url(#storm)"
            stroke="#ff9963"
            strokeDasharray="6 6"
            strokeWidth="1.4"
            strokeOpacity=".75"
          />
          <path d={area} fill="url(#danger)" />
          {majorRoads.map(([name, x, y, r], i) => (
            <text
              key={name}
              x={x}
              y={y}
              textAnchor="middle"
              fill={i === 5 ? '#61aac0' : '#8397ae'}
              fontSize={i === 5 ? 15 : 11}
              letterSpacing={i === 5 ? 15 : 3}
              transform={'rotate(' + r + ' ' + x + ' ' + y + ')'}
            >
              {i === 5
                ? '珠江'
                : zoneIndex
                  ? ['北环路', '东一路', '南环路', '中山路', '滨河路'][i]
                  : name}
            </text>
          ))}
          {zoneNames[zoneIndex].map((name, i) => (
            <text
              key={name}
              x={labels[i][0]}
              y={labels[i][1]}
              textAnchor="middle"
              fill="#b4c6d7"
              letterSpacing="1"
              stroke="#122133"
              strokeWidth="3"
              paintOrder="stroke"
              fontSize="13"
            >
              {name}
            </text>
          ))}
          {routes &&
            (newRoutes
              ? plans
              : risk.map((o, i) => ({ order: o.id, rider: fleet[(i + 1) % fleet.length].id }))
            ).map((p, i) => {
              const o = z.orders.find((o) => o.id === p.order)!,
                r = z.riders.find((r) => r.id === p.rider)!
              const path = route(r.x, r.y, o.x, o.y),
                color = newRoutes ? '#44ebc1' : '#ff9562'
              return (
                <g key={p.order}>
                  <path d={path} fill="none" stroke="#132235" strokeWidth={5} />
                  <path
                    d={path}
                    fill="none"
                    stroke={color}
                    strokeWidth={newRoutes ? 2.8 : 1.7}
                    strokeOpacity={newRoutes ? 0.96 : 0.81}
                    strokeDasharray={newRoutes ? '' : '6 5'}
                    strokeLinejoin="round"
                  />
                  <circle r={newRoutes ? 3 : 2.4} fill="#f4fbff">
                    <animateMotion path={path} dur={4 + (i % 3) + 's'} repeatCount="indefinite" />
                  </circle>
                </g>
              )
            })}
          {z.orders.map((o, i) => {
            const active = o.eta > o.limit,
              done =
                job?.status === 'completed' &&
                active &&
                !!plans?.some((p) => p.order === o.id && p.after <= p.limit)
            const c = done ? '#3fe9c1' : active ? '#ff8255' : '#82a7cc'
            return (
              <g
                data-pin="order"
                key={o.id}
                role="button"
                tabIndex={0}
                aria-label={o.site + ' ' + o.id}
                transform={'translate(' + o.x + ' ' + o.y + ')'}
                className="pin"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') pick(o)
                }}
                onClick={() => pick(o)}
              >
                <circle r="22" fill="transparent" />
                {active && !done && (
                  <>
                    <circle r="21" fill={c} opacity=".14" />
                    <circle
                      r="20"
                      stroke={c}
                      strokeWidth="1"
                      fill="none"
                      className="ping"
                      style={{ animationDelay: i * 0.3 + 's' }}
                    />
                  </>
                )}
                <circle
                  r={active ? 12 : 6}
                  fill={active ? c : '#172b42'}
                  stroke={active ? '#ffd5b9' : c}
                  strokeWidth={active ? 1.5 : 2}
                />
                {active && (
                  <text y="5" textAnchor="middle" fontSize="15" fontWeight="850" fill="#28221e">
                    {done ? '✓' : '!'}
                  </text>
                )}
              </g>
            )
          })}
          {fleet
            .filter(
              (r) =>
                job?.status !== 'completed' ||
                r.slots > (plans?.filter((p) => p.rider === r.id).length ?? 0),
            )
            .map((r, i) => (
              <g key={r.id} transform={'translate(' + r.x + ' ' + r.y + ')'}>
                <circle r="13" fill="#123a3f" stroke="#47e2be" strokeWidth="1.4" />
                <path
                  d="M0 -8L6 6 0 3 -6 6Z"
                  fill="#67f7d2"
                  transform={'rotate(' + (i * 67 + 36) + ')'}
                />
              </g>
            ))}
          <g transform="translate(457 258)">
            <rect x="-38" y="-17" width="76" height="31" rx="6" fill="#172333dd" stroke="#596579" />
            <text
              y="4"
              fontSize="14"
              letterSpacing="2"
              textAnchor="middle"
              fill="#f1f5ff"
              fontWeight="620"
            >
              {z.zone}区
            </text>
          </g>
        </g>
        <rect width="960" height="530" fill="url(#veil)" pointerEvents="none" />
      </svg>
      <div className="mapcorner">
        <button className="zonebutton" disabled={!allowChange} onClick={() => toggle(!zones)}>
          <MapPinned size={16} />
          广州 · {z.zone}区<ChevronDown size={13} />
        </button>
        <span className="weather">
          {zoneIndex === 0 ? <CloudRain size={16} /> : <CarFront size={16} />}
          {z.weather}预警
        </span>
      </div>
      {zones && (
        <div className="zonelist">
          {cities.map((d) => (
            <button
              key={d.zone}
              onClick={() => {
                choose(d)
                toggle(false)
              }}
            >
              {d.zone}区 <span>{d.weather}</span>
            </button>
          ))}
        </div>
      )}
      <div className="mapright">
        <button
          className={routes ? 'lit' : ''}
          aria-label="显示或隐藏路线"
          onClick={() => paint(!routes)}
        >
          <Layers3 />
        </button>
        <button aria-label="放大地图" onClick={() => scale(Math.min(1.85, zoom + 0.18))}>
          <Plus />
        </button>
        <button aria-label="缩小地图" onClick={() => scale(Math.max(0.9, zoom - 0.18))}>
          <Minus />
        </button>
        <button aria-label="复位地图" onClick={select}>
          <Crosshair />
        </button>
      </div>
      <div className="north">
        <Navigation size={15} fill="currentColor" />
        <b>N</b>
      </div>
      {focus && (
        <div className="orderpop">
          <div>
            <b>{focus.site}</b>
            <button aria-label="关闭订单" onClick={() => pick(null)}>
              <X size={15} />
            </button>
          </div>
          <span className="mono">{focus.id}</span>
          <p>
            承诺 {focus.limit} 分钟 · 预计 {focus.eta} 分钟
          </p>
          {plans?.find((p) => p.order === focus.id) && (
            <p className="green">改派后预计 {plans.find((p) => p.order === focus.id)?.after} 分钟</p>
          )}
          <button onClick={showOrders}>查看订单与运力 ↗</button>
        </div>
      )}
      <div
        className={
          'maplegend ' + (newRoutes ? 'replanned' : '') + (job?.status === 'completed' ? ' settled' : '')
        }
      >
        <span>
          <i />
          {job?.status === 'completed' ? '已改派' : '风险订单'}
        </span>
        <span>
          <i />
          可用骑手
        </span>
        {routes && (
          <span>
            <i />
            {newRoutes ? '新路线' : '原路线'}
          </span>
        )}
      </div>
      <div className="mapnote">
        {newRoutes ? '预计合计节省 ' + saved + ' 分钟' : '模拟路网 · 非导航地图'}
      </div>
    </div>
  )
}
