import { test, expect } from '@playwright/test'

test('send a queued message to two chats', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /Send message to multiple channels/ }).click()

  const pending = page.getByRole('region', { name: 'Pending messages' })
  await expect(pending.getByText('Weekend photo')).toBeVisible()
  // the preview comes through the proxy, with the token added on the server
  await expect.poll(() => pending.getByRole('img', { name: 'photo.png' }).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1)

  await pending.getByRole('button', { name: 'Select' }).click()
  await page.getByRole('checkbox', { name: /Ann/ }).check()
  await page.getByRole('checkbox', { name: /Family/ }).check()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('2 recipients')).toBeVisible()
  await page.getByRole('button', { name: 'Send', exact: true }).click()

  await expect(page.getByRole('listitem').filter({ hasText: 'Ann — Sent' })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Family — Sent' })).toBeVisible()
})

// The speech page's styles once reached this page: its `input { width: 100% }` squeezed each name to one letter wide.
test('chat names stay readable after a visit to the speech page', async ({ page }) => {
  await page.goto('/tts')
  await page.waitForFunction(() => (document.querySelector('#__nuxt') as any)?.__vue_app__) // hydrated
  await page.evaluate(() => (document.querySelector('#__nuxt') as any).__vue_app__.config.globalProperties.$router.push('/share'))
  await page.getByRole('region', { name: 'Shared files' }).waitFor()
  await page.getByRole('button', { name: /^(Select|Send again)$/ }).first().click()
  const checkbox = page.getByRole('checkbox', { name: /Family/ })
  expect((await checkbox.boundingBox())!.width).toBeLessThan(40)
  expect((await page.getByText('Family', { exact: true }).boundingBox())!.width).toBeGreaterThan(40)
})

test('the outbox refuses a request of another site', async ({ request }) => {
  expect((await request.get('/api/share')).status()).toBe(200)
  expect((await request.get('/api/share', { headers: { origin: 'http://evil.example' } })).status()).toBe(403)
})
