import { test, expect } from '@playwright/test'

test('static demo stays on its own origin and reports loss of network', async ({
  page,
  baseURL,
  context,
}) => {
  const forbidden: string[] = []
  page.on('request', (req) => {
    if (!req.url().startsWith('http')) return
    const u = new URL(req.url())
    if (u.origin !== new URL(baseURL!).origin || u.pathname.includes('/api/') || req.method() !== 'GET')
      forbidden.push(u.pathname)
  })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.goto('./', { waitUntil: 'networkidle' })
  await expect(page.getByText('演示模式', { exact: false }).first()).toBeVisible()
  await context.setOffline(true)
  await expect(page.getByRole('alert')).toContainText('已离线')
  await context.setOffline(false)
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1920)
  expect(forbidden).toEqual([])
})
