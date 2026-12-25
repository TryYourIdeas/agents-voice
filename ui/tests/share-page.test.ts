import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within, cleanup } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import Share from '../pages/share.vue'

const stubs = { NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } }
const LUIS = '521111@c.us'
const TEAM = '1203@g.us'
const chats = [{ id: LUIS, name: 'Luis', isGroup: false }, { id: TEAM, name: 'Team', isGroup: true }]
const pendingId = '11111111-1111-4111-8111-111111111111'
const sharedId = '22222222-2222-4222-8222-222222222222'

let messages: any[]
/** Result that the fake bot records for a recipient; default "sent". */
let outcome: (id: string) => string
let fetchMock: ReturnType<typeof vi.fn>

function seed() {
  messages = [
    { id: pendingId, device: 'primary', queuedAt: '2026-12-25T10:00:00.000Z', queuedFrom: 'side panel', text: '<b>Hello</b>', status: 'pending', deliveries: [] },
    {
      id: sharedId, device: 'luis-cel', queuedAt: '2026-12-24T09:00:00.000Z', queuedFrom: 'Family', text: 'The clip',
      file: { name: 'clip.mp4', mimeType: 'video/mp4', size: 2 * 1024 * 1024 }, status: 'sent',
      deliveries: [{ recipientId: TEAM, recipientName: 'Team', result: 'sent', at: '2026-12-24T09:05:00.000Z' }],
    },
  ]
}

const posts = () => fetchMock.mock.calls.filter(([, o]) => o?.method === 'POST')

beforeEach(() => {
  seed()
  outcome = () => 'sent'
  fetchMock = vi.fn(async (url: string, opts?: any) => {
    if (url === '/api/share') return structuredClone(messages)
    if (url.startsWith('/api/share/recipients/')) return chats
    const [, , , , id, action] = url.split('/')
    const message = messages.find((m) => m.id === id)
    if (action === 'send') {
      message.deliveries.push(...opts.body.recipientIds.map((r: string) => {
        const result = outcome(r)
        return { recipientId: r, recipientName: chats.find((c) => c.id === r)!.name, result, ...(result === 'failed' ? { error: 'Chat not found' } : {}) }
      }))
      message.status = message.deliveries.some((d: any) => d.result === 'not_sent') ? 'sending' : 'sent'
      return {}
    }
    if (action === 'discard') {
      messages = messages.filter((m) => m.id !== id)
      return null
    }
    throw new Error('unexpected ' + url)
  })
  vi.stubGlobal('$fetch', fetchMock)
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

async function open() {
  const user = userEvent.setup()
  const view = render(Share, { global: { stubs } })
  await screen.findByRole('button', { name: 'Select' })
  return { user, view }
}
const section = (name: string) => within(screen.getByRole('region', { name }))
const click = (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(screen.getByRole('button', { name }))
async function toConfirm(user: ReturnType<typeof userEvent.setup>, ...names: RegExp[]) {
  await click(user, 'Select')
  for (const name of names) await user.click(await screen.findByRole('checkbox', { name }))
  await click(user, 'Continue')
}

describe('share page', () => {
  it('lists pending messages and, apart, shared files with metadata', async () => {
    await open()
    const pending = section('Pending messages')
    expect(pending.getByText('<b>Hello</b>')).toBeTruthy() // as text, not as markup
    expect(pending.getByText(/primary/)).toBeTruthy()
    expect(pending.getByText(/side panel/)).toBeTruthy()
    expect(pending.queryByText('clip.mp4')).toBeNull()

    const shared = section('Shared files')
    for (const text of [/clip\.mp4/, /video\/mp4/, /2\.0 MB/, /The clip/, /2026/, /luis-cel/, /Family/, /Sent/, /Team/]) {
      expect(shared.getAllByText(text).length).toBeGreaterThan(0)
    }
    expect(shared.queryByText('<b>Hello</b>')).toBeNull()
    const video = document.querySelector('video')!
    expect(video.getAttribute('src')).toBe(`/api/share/luis-cel/${sharedId}/file`)
    expect(video.hasAttribute('controls')).toBe(true)
  })

  it.each([
    ['photo.png', 'image/png', 'img'],
    ['voice.ogg', 'audio/ogg', 'audio[controls]'],
    ['notes.pdf', 'application/pdf', 'a[download="notes.pdf"]'],
  ])('previews %s', async (name, mimeType, selector) => {
    messages[1].file = { name, mimeType, size: 100 }
    await open()
    expect(document.querySelector(selector)).not.toBeNull()
  })

  it('goes from message to recipients to confirm, and sends only on Send', async () => {
    const { user } = await open()
    await toConfirm(user, /Luis/, /Team/)
    expect(fetchMock).toHaveBeenCalledWith('/api/share/recipients/primary')
    expect(screen.getByRole('heading', { name: 'Confirm' })).toBeTruthy()
    expect(screen.getByText('<b>Hello</b>')).toBeTruthy()
    expect(screen.getByText('2 recipients')).toBeTruthy()
    expect(posts()).toHaveLength(0)

    await click(user, 'Send')
    expect(posts()).toEqual([[`/api/share/primary/${pendingId}/send`, { method: 'POST', body: { recipientIds: [LUIS, TEAM], seen: 0 } }]])
    expect(await screen.findByRole('heading', { name: 'Result' })).toBeTruthy()
  })

  it('goes back from confirm with the recipients still selected', async () => {
    const { user } = await open()
    await toConfirm(user, /Luis/)
    await click(user, 'Back')
    expect((screen.getByRole('checkbox', { name: /Luis/ }) as HTMLInputElement).checked).toBe(true)
  })

  it('does not continue without a recipient', async () => {
    const { user } = await open()
    await click(user, 'Select')
    await screen.findByRole('checkbox', { name: /Luis/ })
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('filters chats by name and marks groups', async () => {
    const { user } = await open()
    await click(user, 'Select')
    expect(await screen.findByRole('checkbox', { name: /Team.*Group/ })).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: /Luis.*User/ })).toBeTruthy()
    await user.type(screen.getByRole('searchbox', { name: 'Search chats' }), 'tea')
    expect(screen.queryByRole('checkbox', { name: /Luis/ })).toBeNull()
    expect(screen.getByRole('checkbox', { name: /Team/ })).toBeTruthy()
  })

  it('disables Send after the first click', async () => {
    const { user } = await open()
    await toConfirm(user, /Luis/)
    fetchMock.mockImplementation(() => new Promise(() => {}))
    await click(user, 'Send')
    expect((screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement).disabled).toBe(true)
    await click(user, 'Send')
    expect(posts()).toHaveLength(1)
  })

  it('shows the result of each recipient and sends again to the failed ones', async () => {
    outcome = (id) => (id === TEAM ? 'failed' : 'sent')
    const { user } = await open()
    await toConfirm(user, /Luis/, /Team/)
    await click(user, 'Send')
    const rows = await screen.findAllByRole('listitem')
    expect(rows.map((r) => r.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['Luis — Sent', 'Team — Failed: Chat not found'])

    outcome = () => 'sent'
    await click(user, 'Send again to failed')
    expect(posts().at(-1)![1]!.body).toEqual({ recipientIds: [TEAM], seen: 2 })
    expect(await screen.findByText(/Team — Sent/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Send again to failed' })).toBeNull()
  })

  it('reads the status again every 2 s while the send runs, and stops when the page closes', async () => {
    outcome = () => 'not_sent'
    const { user, view } = await open()
    await toConfirm(user, /Luis/)
    vi.useFakeTimers()
    const reads = () => fetchMock.mock.calls.filter(([url]) => url === '/api/share').length
    // fireEvent through the element: userEvent waits on real timers
    screen.getByRole('button', { name: 'Send' }).click()
    await vi.advanceTimersByTimeAsync(0)
    expect(screen.getByText(/Luis — Not sent yet/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Send again to failed' })).toBeNull()

    const before = reads()
    await vi.advanceTimersByTimeAsync(2000)
    expect(reads()).toBe(before + 1)

    view.unmount()
    await vi.advanceTimersByTimeAsync(6000)
    expect(reads()).toBe(before + 1)
  })

  it('stops reading the status when the send ends', async () => {
    outcome = () => 'not_sent'
    const { user } = await open()
    await toConfirm(user, /Luis/)
    vi.useFakeTimers()
    screen.getByRole('button', { name: 'Send' }).click()
    await vi.advanceTimersByTimeAsync(0)
    messages[0].deliveries[0].result = 'sent'
    messages[0].status = 'sent'
    await vi.advanceTimersByTimeAsync(2000)
    expect(screen.getByText(/Luis — Sent/)).toBeTruthy()
    const calls = fetchMock.mock.calls.length
    await vi.advanceTimersByTimeAsync(6000)
    expect(fetchMock.mock.calls.length).toBe(calls)
  })

  it('Send again on a shared file opens the recipients step', async () => {
    const { user } = await open()
    await click(user, 'Send again')
    expect(await screen.findByRole('heading', { name: 'Recipients' })).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/share/recipients/luis-cel')
    expect((screen.getByRole('checkbox', { name: /Team/ }) as HTMLInputElement).checked).toBe(false)
  })

  it('keeps a text message that partly failed in the list, without Discard', async () => {
    messages[0].status = 'partly_failed'
    messages[0].deliveries = [
      { recipientId: LUIS, recipientName: 'Luis', result: 'sent' },
      { recipientId: TEAM, recipientName: 'Team', result: 'failed' },
    ]
    await open()
    const pending = section('Pending messages')
    expect(pending.getByText(/Partly failed/)).toBeTruthy()
    expect(pending.queryByRole('button', { name: 'Discard' })).toBeNull()
  })

  it('keeps the result of each recipient in the list, and sends again to the failed ones from there', async () => {
    messages[1].status = 'partly_failed'
    messages[1].deliveries = [
      { recipientId: TEAM, recipientName: 'Team', result: 'failed', error: 'blocked' },
      { recipientId: LUIS, recipientName: 'Luis', result: 'failed', error: 'timeout' },
      { recipientId: LUIS, recipientName: 'Luis', result: 'sent' },
    ]
    const { user } = await open()
    const shared = section('Shared files')
    expect(shared.getByText(/Team — Failed: blocked/)).toBeTruthy()
    expect(shared.getByText(/Luis — Sent/)).toBeTruthy()
    expect(shared.queryByText(/timeout/)).toBeNull()

    await click(user, 'Send again to failed')
    expect((await screen.findByRole('checkbox', { name: /Team/ }) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('checkbox', { name: /Luis/ }) as HTMLInputElement).checked).toBe(false)
    expect(posts()).toHaveLength(0)
  })

  it('reads the list again when the server refuses a send', async () => {
    const { user } = await open()
    await toConfirm(user, /Luis/)
    const reads = () => fetchMock.mock.calls.filter(([url]) => url === '/api/share').length
    const before = reads()
    const normal = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (url: string, opts?: any) => {
      if (opts?.method === 'POST') throw { data: { error: 'Sent from another page.' } }
      return normal(url, opts)
    })
    await click(user, 'Send')
    expect((await screen.findByRole('alert')).textContent).toBe('Sent from another page.')
    expect(reads()).toBe(before + 1)
  })

  it('discards only after a confirmation', async () => {
    const { user } = await open()
    await click(user, 'Discard')
    await click(user, 'Keep')
    expect(posts()).toHaveLength(0)
    await click(user, 'Discard')
    await click(user, 'Confirm discard')
    expect(posts()).toEqual([[`/api/share/primary/${pendingId}/discard`, { method: 'POST' }]])
    expect(await screen.findByText('No pending messages.')).toBeTruthy()
  })

  it('shows the server error in an alert', async () => {
    const { user } = await open()
    fetchMock.mockImplementation(async () => { throw { data: { error: "The device 'primary' is not connected." } } })
    await click(user, 'Select')
    expect((await screen.findByRole('alert')).textContent).toBe("The device 'primary' is not connected.")
  })

  it('shows why the list cannot be read', async () => {
    fetchMock.mockImplementation(async () => { throw { data: { statusMessage: 'This page works only on the computer that runs it.' } } })
    render(Share, { global: { stubs } })
    expect((await screen.findByRole('alert')).textContent).toBe('This page works only on the computer that runs it.')
  })
})
