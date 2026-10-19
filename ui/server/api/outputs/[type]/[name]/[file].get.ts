import fs from 'node:fs'
import path from 'node:path'
import { PROMPT_TYPES, slugifyName, type PromptType } from '#shared/pipeline'

const MIME: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.mp4': 'video/mp4',
  '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json',
}

export default defineEventHandler((event) => {
  const { type, name, file } = getRouterParams(event)
  if (!PROMPT_TYPES.includes(type as PromptType) || slugifyName(name ?? '') !== name || !file || file !== path.basename(file)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid output path' })
  }
  const full = path.join(typeDir(type as PromptType, 'output'), `${name}.md`, file)
  if (!fs.existsSync(full)) throw createError({ statusCode: 404, statusMessage: 'Output not found' })
  setResponseHeader(event, 'content-type', MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream')
  return sendStream(event, fs.createReadStream(full))
})
