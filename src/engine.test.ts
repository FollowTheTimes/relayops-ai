import { expect, test } from 'vitest'
import {
  advance,
  create,
  decide,
  assign,
  cities,
  quote,
  questionFor,
  fleetOf,
  riskOf,
  saved,
} from './engine'
function waiting() {
  let j = create(questionFor(cities[0]), '天河')
  for (let i = 0; i < 9; i++) j = advance(j)
  return j
}
for (const z of cities)
  test(z.zone + ' 按载量调度', () => {
    const routes = assign(z)
    expect(routes.length).toBe(riskOf(z).length)
    expect(routes.every((r) => r.after <= r.before)).toBe(true)
    for (const rider of fleetOf(z))
      expect(routes.filter((r) => r.rider === rider.id).length).toBeLessThanOrEqual(rider.slots)
  })
test('审批为强制检查点，可序列化并恢复', () => {
  const j = waiting()
  expect(j.status).toBe('waiting')
  expect(advance(j)).toEqual(j)
  expect(j.ticket).toBeUndefined()
  expect(saved(j.routes)).toBe(117)
  expect(quote(cities[0])).toBe(62)
  let approved = decide(JSON.parse(JSON.stringify(j)), 'edit', 50, '调整')
  for (let i = 0; i < 3; i++) approved = advance(approved)
  expect(approved.ticket?.budget).toBe(50)
  expect(approved.status).toBe('completed')
  expect(advance(approved)).toBe(approved)
  expect(() => decide(approved, 'approve', 50, '')).toThrow()
})
test('驳回后不建单', () => {
  const j = decide(waiting(), 'reject', 62, '不通过')
  expect(advance(j).status).toBe('rejected')
  expect(j.ticket).toBeUndefined()
})
test('非调度问题不能创建任务', () => expect(() => create('天气如何', '海珠')).toThrow())
test('不能绕过审批或输入负数', () => {
  expect(() => decide(waiting(), 'approve', 10, '')).toThrow()
  expect(() => decide(waiting(), 'edit', -2, '')).toThrow()
})
