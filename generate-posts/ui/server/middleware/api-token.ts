import { checkBearerToken } from '#shared/api-token'

// The token-protected API for other services (e.g. the whatsap-agent) lives under /api/v1/.
// The UI's own /api/* routes stay open for the browser. Fails closed when no token is configured.
export default defineEventHandler((event) => {
  if (!event.path.startsWith('/api/v1/')) return
  const result = checkBearerToken(getHeader(event, 'authorization'), useRuntimeConfig().apiToken as string)
  if (result === 'unconfigured') {
    throw createError({ statusCode: 503, statusMessage: 'API token is not configured (NUXT_API_TOKEN)' })
  }
  if (result === 'unauthorized') {
    setResponseHeader(event, 'www-authenticate', 'Bearer')
    throw createError({ statusCode: 401, statusMessage: 'Invalid or missing API token' })
  }
})
