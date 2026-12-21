import { describe, expect, it } from 'vitest'
import { checkBearerToken } from '#shared/api-token'

describe('checkBearerToken', () => {
  it('fails closed when no token is configured', () => {
    expect(checkBearerToken('Bearer x', '')).toBe('unconfigured')
    expect(checkBearerToken(undefined, undefined)).toBe('unconfigured')
  })
  it('accepts the right token', () => {
    expect(checkBearerToken('Bearer s3cret', 's3cret')).toBe('ok')
    expect(checkBearerToken('bearer s3cret', 's3cret')).toBe('ok')
  })
  it('rejects missing, malformed and wrong tokens', () => {
    expect(checkBearerToken(undefined, 's3cret')).toBe('unauthorized')
    expect(checkBearerToken('s3cret', 's3cret')).toBe('unauthorized')
    expect(checkBearerToken('Bearer wrong!', 's3cret')).toBe('unauthorized')
    expect(checkBearerToken('Bearer s3cre', 's3cret')).toBe('unauthorized')
  })
})
