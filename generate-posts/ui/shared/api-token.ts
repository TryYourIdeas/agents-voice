import { timingSafeEqual } from 'node:crypto'

export type TokenCheck = 'ok' | 'unconfigured' | 'unauthorized'

/** Validates an `Authorization: Bearer <token>` header against the configured API token (constant-time). */
export function checkBearerToken(header: string | undefined, expected: string | undefined): TokenCheck {
  if (!expected) return 'unconfigured'
  const match = /^Bearer\s+(.+)$/i.exec(header ?? '')
  if (!match) return 'unauthorized'
  const given = Buffer.from(match[1]!.trim())
  const want = Buffer.from(expected)
  return given.length === want.length && timingSafeEqual(given, want) ? 'ok' : 'unauthorized'
}
