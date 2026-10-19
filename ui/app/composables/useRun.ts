import type { PromptType, RunOptions, RunStatus } from '#shared/pipeline'

export interface RunView {
  id: string
  type: PromptType
  name: string
  options: RunOptions
  status: RunStatus
  lines: string[]
  outputs: { dir: string; files: string[] }[]
  resumed: boolean
}

export function useRun() {
  const run = ref<RunView | null>(null)
  const error = ref('')
  let source: EventSource | null = null

  function follow() {
    source?.close()
    source = new EventSource('/api/runs/events')
    source.addEventListener('snapshot', (e) => {
      run.value = JSON.parse((e as MessageEvent).data)
    })
    source.addEventListener('line', (e) => {
      run.value?.lines.push((e as MessageEvent).data)
    })
    source.addEventListener('end', (e) => {
      run.value = JSON.parse((e as MessageEvent).data)
    })
  }

  async function send(body: Record<string, unknown>) {
    error.value = ''
    try {
      run.value = await $fetch<RunView>('/api/runs', { method: 'POST', body })
      follow()
    } catch (e: any) {
      error.value = e?.data?.statusMessage ?? e?.message ?? 'Could not start the run'
    }
  }

  const start = (payload: { type: PromptType; name: string; prompt: string; options: RunOptions }) => send(payload)
  const resume = (payload: { type: PromptType; options: RunOptions }) => send({ ...payload, resume: true })

  async function restore() {
    const existing = await $fetch<RunView | null>('/api/runs/current').catch(() => null)
    if (existing) {
      run.value = existing
      follow()
    }
  }

  onMounted(restore)
  onBeforeUnmount(() => source?.close())

  const running = computed(() => run.value?.status === 'running')
  return { run, error, running, start, resume }
}
