import { PROMPT_TYPES, slugifyName, type PromptType } from '#shared/pipeline'

export default defineEventHandler(async (event) => {
  const body = await readBody<{ type?: string; name?: string; prompt?: string; options?: { noPost?: boolean; imageOnly?: boolean }; resume?: boolean }>(event)
  if (!body.type || !PROMPT_TYPES.includes(body.type as PromptType)) {
    throw createError({ statusCode: 400, statusMessage: 'Unknown prompt type' })
  }
  if (body.resume) {
    try {
      return resumeRun(body.type as PromptType, body.options ?? {})
    } catch (e) {
      throw runError(e)
    }
  }
  const name = slugifyName(body.name ?? '')
  if (!name) throw createError({ statusCode: 400, statusMessage: 'A prompt name is required' })
  if (!body.prompt?.trim()) throw createError({ statusCode: 400, statusMessage: 'The prompt text is required' })
  try {
    return startRun(body.type as PromptType, name, body.prompt, body.options ?? {})
  } catch (e) {
    throw runError(e, name)
  }
})

function runError(e: unknown, name = '') {
  const msg = (e as Error).message
  if (msg === 'RUN_IN_PROGRESS') return createError({ statusCode: 409, statusMessage: 'A run is already in progress' })
  if (msg === 'PROMPT_EXISTS') return createError({ statusCode: 409, statusMessage: `A prompt named "${name}" is already queued` })
  if (msg === 'NOTHING_TO_RESUME') return createError({ statusCode: 409, statusMessage: 'There are no interrupted or queued prompts to run' })
  console.error('[generate-ui] failed to start run', e)
  return createError({ statusCode: 500, statusMessage: 'Could not start the run' })
}
