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

test('the outbox refuses a request of another site', async ({ request }) => {
  expect((await request.get('/api/share')).status()).toBe(200)
  expect((await request.get('/api/share', { headers: { origin: 'http://evil.example' } })).status()).toBe(403)
})
