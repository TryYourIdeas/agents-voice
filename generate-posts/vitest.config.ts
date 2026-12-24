import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['video-engine/**/*.test.ts', 'tests/**/*.test.ts', 'generation/**/*.test.ts', 'mcp/**/*.test.ts'] },
});
