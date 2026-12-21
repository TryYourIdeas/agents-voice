import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const pending = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixture/prompts-tip/pending')
const output = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixture/prompts-tip/output')

test.afterAll(() => {
  fs.rmSync(output, { recursive: true, force: true })
  fs.rmSync(pending, { recursive: true, force: true })
  fs.rmSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixture/prompts-tip/in-progress'), { recursive: true, force: true })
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

test('resumes an interrupted prompt', async ({ page }) => {
  const inProgress = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixture/prompts-tip/in-progress')
  fs.mkdirSync(inProgress, { recursive: true })
  fs.writeFileSync(path.join(inProgress, 'stuck-tip.md'), 'left behind')

  const hydrated = page.waitForResponse('**/api/queue?type=post-image')
  await page.goto('/')
  await hydrated
  await page.getByLabel('Tip (image)').check()
  await expect(page.getByText('Interrupted, not finished: stuck-tip.md')).toBeVisible()
  await page.getByRole('button', { name: 'Resume interrupted' }).click()

  await expect(page.getByRole('status').filter({ hasText: 'Finished' })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('heading', { name: /resumed stuck-tip/ })).toBeVisible()
  await expect(page.getByRole('link', { name: 'tip.md' })).toBeVisible()
  expect(fs.existsSync(path.join(inProgress, 'stuck-tip.md'))).toBe(false)
  await expect(page.getByText(/Interrupted, not finished/)).toBeHidden()
})

test('runs a queued prompt without adding a new one', async ({ page }) => {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixture/prompts-tip/pending')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'queued-tip.md'), 'waiting')

  const hydrated = page.waitForResponse('**/api/queue?type=post-image')
  await page.goto('/')
  await hydrated
  await page.getByLabel('Tip (image)').check()
  await page.getByRole('button', { name: 'Run queued prompts' }).click()

  // the server keeps the previous run, so wait for this run's heading before checking it finished
  await expect(page.getByRole('heading', { name: /resumed queued-tip/ })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'Finished' })).toBeVisible({ timeout: 20_000 })
  expect(fs.existsSync(path.join(dir, 'queued-tip.md'))).toBe(false)
})

test('creates an animation prompt and shows its animation steps and video', async ({ page }) => {
  const animationOutput = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixture/prompts-animation/output')
  try {
    const hydrated = page.waitForResponse('**/api/queue?type=post-image')
    await page.goto('/')
    await hydrated
    await page.getByLabel('Post (animation)').check()
    await page.getByLabel('Prompt name').fill('E2E Animation')
    await page.getByLabel('Prompt', { exact: true }).fill('Explain testing')
    await page.getByRole('button', { name: 'Generate' }).click()

    await expect(page.getByRole('status').filter({ hasText: 'Finished' })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText('Render animation').locator('..')).toHaveAttribute('data-state', 'done')
    await expect(page.getByRole('link', { name: 'video-1.mp4' })).toBeVisible()
    expect(fs.existsSync(path.join(animationOutput, 'e2e-animation.md', 'post.md'))).toBe(true)
  } finally {
    fs.rmSync(animationOutput, { recursive: true, force: true })
  }
})
