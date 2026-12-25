import { describe, it, expect } from 'vitest'
import { isLocalRequest, sharePath } from '../server/utils/share-proxy'

describe('isLocalRequest', () => {
  it.each([
    ['localhost:3000', undefined],
    ['localhost:3000', 'http://localhost:3000'],
    ['127.0.0.1:3000', 'http://127.0.0.1:3000'],
    ['[::1]:3000', undefined],
  ])('accepts Host %s with Origin %s', (host, origin) => expect(isLocalRequest(host, origin)).toBe(true))

  it.each([
    ['192.168.1.5:3000', undefined],
    ['evil.example', undefined],
    [undefined, undefined],
    ['localhost:3000', 'http://evil.example'],
    ['localhost:3000', 'http://localhost:4000'],
    ['localhost:3000', 'null'],
  ])('refuses Host %s with Origin %s', (host, origin) => expect(isLocalRequest(host, origin)).toBe(false))
})

describe('sharePath', () => {
  const id = '00000000-0000-0000-0000-000000000000'
  it('builds the bot path of a message action', () => {
    expect(sharePath('primary', id, 'send')).toBe(`/api/outbox/primary/${id}/send`)
  })
  it.each([['../x', id], ['primary', 'nope']])('refuses %s / %s', (device, messageId) => {
    expect(() => sharePath(device, messageId, 'file')).toThrow()
  })
})
