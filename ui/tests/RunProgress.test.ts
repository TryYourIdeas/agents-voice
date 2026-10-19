import { render, screen } from '@testing-library/vue'
import { describe, expect, it } from 'vitest'
import RunProgress from '../app/components/RunProgress.vue'

const base = { id: '1', type: 'tip-image', name: 'x', options: {}, outputFiles: [] } as const

describe('RunProgress', () => {
  it('shows step states and status accessibly', () => {
    render(RunProgress, {
      props: { run: { ...base, status: 'running', lines: ['Improving prompt...', 'Writing tip...'] } },
    })
    expect(screen.getByRole('status')).toHaveTextContent('Running')
    expect(screen.getByText('Write tip').closest('li')).toHaveAttribute('data-state', 'active')
    expect(screen.getByText('Improve prompt').closest('li')).toHaveAttribute('data-state', 'done')
  })

  it('shows output files and image when finished', () => {
    render(RunProgress, {
      props: { run: { ...base, status: 'succeeded', lines: [], outputFiles: ['tip.md', 'image-1.jpg'] } },
    })
    expect(screen.getByRole('link', { name: 'tip.md' })).toHaveAttribute('href', '/api/outputs/tip-image/x/tip.md')
    expect(screen.getByRole('img', { name: /Generated image/ })).toBeInTheDocument()
  })
})
