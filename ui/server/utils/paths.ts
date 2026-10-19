import path from 'node:path'
import { TYPES, type PromptType } from '#shared/pipeline'

export function projectRoot(): string {
  const configured = useRuntimeConfig().generatePostsRoot as string
  return configured ? path.resolve(configured) : path.resolve(process.cwd(), '..')
}

export function typeDir(type: PromptType, sub: 'pending' | 'in-progress' | 'done' | 'output'): string {
  return path.join(projectRoot(), TYPES[type].promptsDir, sub)
}

export function debugLog(...args: unknown[]): void {
  if (String(useRuntimeConfig().addDebugLogs) === 'true') console.log('[generate-ui]', ...args)
}
