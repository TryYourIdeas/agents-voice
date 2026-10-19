import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { TYPES, type PromptType, type RunOptions, type RunStatus } from '#shared/pipeline'

export interface Run {
  id: string
  type: PromptType
  name: string
  options: RunOptions
  status: RunStatus
  lines: string[]
  startedAt: string
  finishedAt?: string
  exitCode?: number | null
  /** every prompt the script was handed (interrupted, queued or new) and its output files once finished */
  outputs: { dir: string; files: string[] }[]
  resumed: boolean
}

const MAX_LINES = 5000
export const runEvents = new EventEmitter()
let current: Run | null = null

export function getCurrentRun(): Run | null {
  return current
}

export function listOutputFiles(type: PromptType, dirName: string): string[] {
  const dir = path.join(typeDir(type, 'output'), dirName)
  try {
    return fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort()
  } catch {
    return []
  }
}

function listFiles(type: PromptType, sub: 'pending' | 'in-progress'): string[] {
  try {
    return fs.readdirSync(typeDir(type, sub)).filter((f) => fs.statSync(path.join(typeDir(type, sub), f)).isFile()).sort()
  } catch {
    return []
  }
}

/** pending = waiting in the queue; interrupted = left in in-progress by a run that did not finish */
export function listQueue(type: PromptType): { pending: string[]; interrupted: string[] } {
  return { pending: listFiles(type, 'pending'), interrupted: listFiles(type, 'in-progress') }
}

function pushLine(run: Run, line: string): void {
  run.lines.push(line)
  if (run.lines.length > MAX_LINES) run.lines.splice(0, run.lines.length - MAX_LINES)
  runEvents.emit('line', line)
}

export function startRun(type: PromptType, name: string, prompt: string, options: RunOptions): Run {
  if (current?.status === 'running') throw new Error('RUN_IN_PROGRESS')
  const pendingDir = typeDir(type, 'pending')
  fs.mkdirSync(pendingDir, { recursive: true })
  const file = path.join(pendingDir, `${name}.md`)
  if (fs.existsSync(file)) throw new Error('PROMPT_EXISTS')
  fs.writeFileSync(file, prompt.trim() + '\n', { flag: 'wx' })
  return launch(type, name, options, false)
}

/** Re-runs the type's script without adding a prompt: it picks up whatever was left in in-progress/ and pending/. */
export function resumeRun(type: PromptType, options: RunOptions): Run {
  if (current?.status === 'running') throw new Error('RUN_IN_PROGRESS')
  const { interrupted, pending } = listQueue(type)
  if (!interrupted.length && !pending.length) throw new Error('NOTHING_TO_RESUME')
  return launch(type, [...interrupted, ...pending].map((f) => path.parse(f).name).join(', '), options, true)
}

function launch(type: PromptType, name: string, options: RunOptions, resumed: boolean): Run {
  const def = TYPES[type]
  const { pending, interrupted } = listQueue(type)
  const handled = [...interrupted, ...pending]

  const args = [def.script]
  const effective: RunOptions = {
    noPost: def.supportsNoPost && options.noPost,
    imageOnly: def.supportsImageOnly && options.imageOnly,
  }
  if (effective.noPost) args.push('--no-post')
  if (effective.imageOnly) args.push('--image-only')

  const run: Run = {
    id: `${Date.now()}`,
    type,
    name,
    options: effective,
    status: 'running',
    lines: [],
    startedAt: new Date().toISOString(),
    outputs: [],
    resumed,
  }
  current = run
  debugLog(resumed ? 'resuming run' : 'starting run', run.id, handled, 'node', args.join(' '), 'in', projectRoot())
  pushLine(run, `$ node ${args.join(' ')}`)

  const child = spawn('node', args, { cwd: projectRoot(), env: process.env })
  const feed = (buf: Buffer) => {
    for (const l of buf.toString('utf8').split(/\r?\n/)) if (l.length) pushLine(run, l)
  }
  child.stdout.on('data', feed)
  child.stderr.on('data', feed)
  const finish = (code: number | null, err?: Error) => {
    if (run.status !== 'running') return
    if (err) pushLine(run, `Error: ${err.message}`)
    run.exitCode = code
    run.status = code === 0 && !err ? 'succeeded' : 'failed'
    run.finishedAt = new Date().toISOString()
    run.outputs = handled.map((dir) => ({ dir, files: listOutputFiles(type, dir) }))
    console.log(`[generate-ui] run ${run.id} (${type}/${name}) ${run.status}, exit code ${code}`)
    runEvents.emit('end', run)
  }
  child.on('error', (e) => finish(null, e))
  child.on('close', (code) => finish(code))
  return run
}
