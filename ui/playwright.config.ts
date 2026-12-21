import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from '@playwright/test'

// Override when 3100 is taken (the docker stack publishes the UI there).
const port = process.env.E2E_PORT ?? '3100'
const fixture = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'e2e/fixture')

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  workers: 1,
  use: { baseURL: `http://localhost:${port}` },
  webServer: {
    command: `npx nuxt dev --port ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { NUXT_IGNORE_LOCK: '1', NUXT_GENERATE_POSTS_ROOT: fixture, NUXT_ADD_DEBUG_LOGS: 'true' },
  },
})
