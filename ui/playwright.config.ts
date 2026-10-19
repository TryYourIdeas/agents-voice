import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from '@playwright/test'

const fixture = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'e2e/fixture')

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  workers: 1,
  use: { baseURL: 'http://localhost:3100' },
  webServer: {
    command: 'npx nuxt dev --port 3100',
    url: 'http://localhost:3100',
    reuseExistingServer: false,
    timeout: 120_000,
    env: { NUXT_IGNORE_LOCK: '1', NUXT_GENERATE_POSTS_ROOT: fixture, NUXT_ADD_DEBUG_LOGS: 'true' },
  },
})
