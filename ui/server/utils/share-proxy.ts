// The web UI side of the outbox: only a browser on this computer, on this site, reaches the bot's outbox API. The
// token is added here and never goes to the browser.
import type { H3Event } from 'h3'
import { createError, getRequestHeader, proxyRequest } from 'h3'
import { requireDeviceName } from './device-name'

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]']
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** Also stops DNS rebinding (Host) and requests of other sites (Origin). */
export function isLocalRequest(host: string | undefined, origin: string | undefined): boolean {
  if (!host || !LOCAL_HOSTS.includes(host.replace(/:\d+$/, ''))) return false
  if (origin === undefined) return true
  return URL.canParse(origin) && new URL(origin).host === host
}

export function sharePath(device: string | undefined, id: string | undefined, action: 'file' | 'send' | 'discard'): string {
  const name = requireDeviceName(device)
  if (!id || !ID_RE.test(id)) throw createError({ statusCode: 400, statusMessage: 'Unknown message.' })
  return `/api/outbox/${name}/${id}/${action}`
}

export function shareProxy(event: H3Event, path: string) {
  if (!isLocalRequest(getRequestHeader(event, 'host'), getRequestHeader(event, 'origin'))) {
    throw createError({ statusCode: 403, statusMessage: 'This page works only on the computer that runs it.' })
  }
  const { whatsapApiUrl, outboxToken } = useRuntimeConfig()
  return proxyRequest(event, `${whatsapApiUrl}${path}`, { headers: { 'x-outbox-token': outboxToken } })
}
