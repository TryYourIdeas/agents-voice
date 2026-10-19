import { PROMPT_TYPES, type PromptType } from '#shared/pipeline'

export default defineEventHandler((event) => {
  const type = getQuery(event).type as string
  if (!PROMPT_TYPES.includes(type as PromptType)) throw createError({ statusCode: 400, statusMessage: 'Unknown prompt type' })
  return { queued: listQueue(type as PromptType) }
})
