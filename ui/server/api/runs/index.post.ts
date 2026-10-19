import { PROMPT_TYPES, slugifyName, type PromptType } from '#shared/pipeline'

export default defineEventHandler(async (event) => {
  const body = await readBody<{ type?: string; name?: string; prompt?: string; options?: { noPost?: boolean; imageOnly?: boolean } }>(event)
  if (!body.type || !PROMPT_TYPES.includes(body.type as PromptType)) {
    throw createError({ statusCode: 400, statusMessage: 'Unknown prompt type' })
  }
  const name = slugifyName(body.name ?? '')
  if (!name) throw createError({ statusCode: 400, statusMessage: 'A prompt name is required' })
  if (!body.prompt?.trim()) throw createError({ statusCode: 400, statusMessage: 'The prompt text is required' })
  try {
    return startRun(body.type as PromptType, name, body.prompt, body.options ?? {})
  } catch (e) {
    const msg = (e as Error).message
    if (msg === 'RUN_IN_PROGRESS') throw createError({ statusCode: 409, statusMessage: 'A run is already in progress' })
    if (msg === 'PROMPT_EXISTS') throw createError({ statusCode: 409, statusMessage: `A prompt named "${name}" is already queued` })
    console.error('[generate-ui] failed to start run', e)
    throw createError({ statusCode: 500, statusMessage: 'Could not start the run' })
  }
})
