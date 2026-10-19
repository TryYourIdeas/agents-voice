import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const pending = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixture/prompts-tip/pending')
const output = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixture/prompts-tip/output')

test.afterAll(() => {
  fs.rmSync(output, { recursive: true, force: true })
})

test('creates a tip prompt, runs generation and shows progress', async ({ page }) => {
  const hydrated = page.waitForResponse('**/api/queue?type=post-image')
  await page.goto('/')
  await hydrated
  await page.getByLabel('Tip (image)').check()
  await page.getByLabel('Prompt name').fill('E2E Tip')
  await page.getByLabel('Prompt', { exact: true }).fill('Write a tip about testing')
  await page.getByRole('button', { name: 'Generate' }).click()

  await expect(page.getByRole('status').filter({ hasText: 'Running' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Generate' })).toBeDisabled()
  await expect(page.getByText('Improve prompt').locator('..')).toHaveAttribute('data-state', /done|active/)
  await expect(page.getByRole('status').filter({ hasText: 'Finished' })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('link', { name: 'tip.md' })).toBeVisible()
  expect(fs.existsSync(path.join(output, 'e2e-tip.md', 'tip.md'))).toBe(true)
  expect(fs.existsSync(path.join(pending, 'e2e-tip.md'))).toBe(false)
})
