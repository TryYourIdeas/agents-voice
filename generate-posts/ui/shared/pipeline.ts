export type PromptType = 'post-image' | 'post-video' | 'post-animation' | 'tip-image'
export type RunStatus = 'idle' | 'running' | 'succeeded' | 'failed'
export type StepState = 'pending' | 'active' | 'done' | 'failed'

export interface RunOptions {
  noPost?: boolean
  imageOnly?: boolean
}

interface StepDef {
  id: string
  label: string
  pattern: RegExp
  /** While this step is active, the last console line matching this (capture group 1) is shown as its detail, e.g. "900/1686 frames". */
  detail?: RegExp
  // Hidden when this returns false for the chosen options
  when?: (o: RunOptions) => boolean
}

export interface TypeDef {
  label: string
  script: string
  promptsDir: string
  /** name of the written text file in the output folder */
  textFile: string
  supportsNoPost: boolean
  supportsImageOnly: boolean
  steps: StepDef[]
}

const full = (o: RunOptions) => !o.imageOnly
const publishes = (o: RunOptions) => !o.imageOnly && !o.noPost

const imageSteps: StepDef[] = [
  { id: 'style', label: 'Select image style', pattern: /^Selecting image prompt style/ },
  { id: 'image-prompt', label: 'Build image prompt', pattern: /^Building image prompt/ },
  { id: 'image', label: 'Generate image', pattern: /^Generating image/ },
]

export const TYPES: Record<PromptType, TypeDef> = {
  'post-image': {
    label: 'Post (image)',
    script: 'post-with-image.js',
    promptsDir: 'prompts-post',
    textFile: 'post.md',
    supportsNoPost: true,
    supportsImageOnly: true,
    steps: [
      { id: 'improve', label: 'Improve prompt', pattern: /^Improving prompt/, when: full },
      { id: 'write', label: 'Write post', pattern: /^Writing post/, when: full },
      { id: 'humanize', label: 'Humanize post', pattern: /^Humanizing post/, when: full },
      { id: 'metadata', label: 'Build metadata', pattern: /^Building article metadata/, when: full },
      ...imageSteps,
      { id: 'social', label: 'Build social post', pattern: /^Building social post/, when: full },
      { id: 'publish', label: 'Publish draft', pattern: /^Publishing article/, when: publishes },
    ],
  },
  'post-video': {
    label: 'Post (video)',
    script: 'post-with-video.js',
    promptsDir: 'prompts-video',
    textFile: 'post.md',
    supportsNoPost: false,
    supportsImageOnly: false,
    steps: [
      { id: 'improve', label: 'Improve prompt', pattern: /^Improving prompt/ },
      { id: 'write', label: 'Write post', pattern: /^Writing post/ },
      { id: 'humanize', label: 'Humanize post', pattern: /^Humanizing post/ },
      { id: 'metadata', label: 'Build metadata', pattern: /^Building article metadata/ },
      { id: 'video-prompt', label: 'Build video prompt', pattern: /^Building video prompt/ },
      { id: 'video', label: 'Generate video', pattern: /^Generating video/ },
      { id: 'social', label: 'Build social post', pattern: /^Building social post/ },
    ],
  },
  'post-animation': {
    label: 'Post (animation)',
    script: 'post-with-animation.js',
    promptsDir: 'prompts-animation',
    textFile: 'post.md',
    supportsNoPost: false,
    supportsImageOnly: false,
    steps: [
      { id: 'improve', label: 'Improve prompt', pattern: /^Improving prompt/ },
      { id: 'write', label: 'Write post', pattern: /^Writing post/ },
      { id: 'humanize', label: 'Humanize post', pattern: /^Humanizing post/ },
      { id: 'metadata', label: 'Build metadata', pattern: /^Building article metadata/ },
      { id: 'script', label: 'Write video script', pattern: /^Writing video script/ },
      { id: 'narration', label: 'Generate narration', pattern: /^Generating narration/ },
      { id: 'storyboard', label: 'Build storyboard', pattern: /^Building storyboard/ },
      { id: 'render', label: 'Render animation', pattern: /^Rendering animation/, detail: /^\[render\] (\d+\/\d+ frames)/ },
      { id: 'audio', label: 'Add music, sound and voice', pattern: /^Adding (music and sound|voice)/ },
      { id: 'social', label: 'Build social post', pattern: /^Building social post/ },
    ],
  },
  'tip-image': {
    label: 'Tip (image)',
    script: 'tips-with-image.js',
    promptsDir: 'prompts-tip',
    textFile: 'tip.md',
    supportsNoPost: true,
    supportsImageOnly: true,
    steps: [
      { id: 'improve', label: 'Improve prompt', pattern: /^Improving prompt/, when: full },
      { id: 'write', label: 'Write tip', pattern: /^Writing tip/, when: full },
      { id: 'humanize', label: 'Humanize tip', pattern: /^Humanizing tip/, when: full },
      { id: 'metadata', label: 'Build metadata', pattern: /^Building tip metadata/, when: full },
      ...imageSteps,
      { id: 'upload', label: 'Upload image', pattern: /^Uploading tip image/, when: publishes },
      { id: 'publish', label: 'Publish draft', pattern: /^Publishing tip/, when: publishes },
    ],
  },
}

export const PROMPT_TYPES = Object.keys(TYPES) as PromptType[]

export interface StepView {
  id: string
  label: string
  state: StepState
  /** Extra progress for the active step (e.g. rendered frames), when the script reports it. */
  detail?: string
}

export interface ProgressSummary {
  /** 1-based position of the active step among the visible steps (the last one once finished). */
  index: number
  total: number
  /** Label of the active step, or null when nothing has started or the run is idle. */
  label: string | null
  detail?: string
  /** Whole-run completion, 0-100, by finished steps. */
  percent: number
}

export function summarizeProgress(steps: StepView[], status: RunStatus): ProgressSummary {
  const total = steps.length
  const done = steps.filter((s) => s.state === 'done').length
  const active = steps.find((s) => s.state === 'active' || s.state === 'failed')
  const index = status === 'succeeded' ? total : active ? steps.indexOf(active) + 1 : done
  return {
    index,
    total,
    label: active?.label ?? null,
    detail: active?.detail,
    percent: total ? Math.round((done / total) * 100) : 0,
  }
}

/**
 * Derives step states from the script's console lines. The step whose marker
 * appeared last is active; earlier visible steps are done. On success every
 * step is done; on failure the active step is marked failed.
 */
export function computeSteps(
  type: PromptType,
  options: RunOptions,
  lines: string[],
  status: RunStatus,
): StepView[] {
  const steps = TYPES[type].steps.filter((s) => !s.when || s.when(options))
  let current = -1
  for (const line of lines) {
    const idx = steps.findIndex((s) => s.pattern.test(line.trim()))
    if (idx > current) current = idx
  }
  return steps.map((s, i) => {
    let state: StepState = 'pending'
    if (status === 'succeeded') state = 'done'
    else if (i < current) state = 'done'
    else if (i === current) state = status === 'failed' ? 'failed' : 'active'
    const view: StepView = { id: s.id, label: s.label, state }
    if (state === 'active' && s.detail) {
      const hit = [...lines].reverse().map((l) => s.detail!.exec(l.trim())).find(Boolean)
      if (hit) view.detail = hit[1]
    }
    return view
  })
}

export function slugifyName(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}
