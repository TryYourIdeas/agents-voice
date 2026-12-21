import { describe, expect, it } from 'vitest'
import { computeSteps, slugifyName } from '#shared/pipeline'

const states = (s: { id: string; state: string }[]) => Object.fromEntries(s.map((x) => [x.id, x.state]))

describe('computeSteps', () => {
  it('marks earlier steps done and the latest marker active', () => {
    const s = states(computeSteps('post-image', {}, ['$ node x', 'Improving prompt...', 'Writing post...'], 'running'))
    expect(s.improve).toBe('done')
    expect(s.write).toBe('active')
    expect(s.humanize).toBe('pending')
  })
  it('marks the active step failed when the run fails', () => {
    const s = states(computeSteps('tip-image', {}, ['Improving prompt...', 'Writing tip...'], 'failed'))
    expect(s.write).toBe('failed')
  })
  it('marks everything done on success', () => {
    const s = computeSteps('post-video', {}, [], 'succeeded')
    expect(s.every((x) => x.state === 'done')).toBe(true)
  })
  it('tracks the animation pipeline from script to voice', () => {
    const lines = ['Improving prompt...', 'Building article metadata...', 'Writing video script...', 'Rendering animation...', '  [render] 300/900 frames', 'Adding voice...']
    const s = states(computeSteps('post-animation', {}, lines, 'running'))
    expect(s.metadata).toBe('done')
    expect(s.render).toBe('done')
    expect(s.audio).toBe('active')
    expect(s.social).toBe('pending')
  })
  it('hides text and publish steps for image-only', () => {
    const ids = computeSteps('post-image', { imageOnly: true }, [], 'running').map((s) => s.id)
    expect(ids).toEqual(['style', 'image-prompt', 'image'])
  })
  it('hides publish steps with no-post', () => {
    const ids = computeSteps('tip-image', { noPost: true }, [], 'running').map((s) => s.id)
    expect(ids).not.toContain('publish')
    expect(ids).not.toContain('upload')
  })
})

describe('slugifyName', () => {
  it('produces a safe file name', () => {
    expect(slugifyName('  Building Safer AIs! ../x ')).toBe('building-safer-ais-x')
    expect(slugifyName('Café Ñandú')).toBe('cafe-nandu')
  })
})
