import { render, screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PromptForm from '../app/components/PromptForm.vue'

beforeEach(() => {
  vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ pending: ['other.md'], interrupted: ['stuck.md'] }))
})

describe('PromptForm', () => {
  it('disables Generate until name and prompt are filled', async () => {
    const user = userEvent.setup()
    render(PromptForm)
    const button = screen.getByRole('button', { name: 'Generate' })
    expect(button).toBeDisabled()
    await user.type(screen.getByLabelText('Prompt name'), 'my post')
    await user.type(screen.getByLabelText('Prompt'), 'about things')
    expect(button).toBeEnabled()
  })

  it('emits the payload with slugified name and options', async () => {
    const user = userEvent.setup()
    const { emitted } = render(PromptForm)
    await user.type(screen.getByLabelText('Prompt name'), 'My Post')
    await user.type(screen.getByLabelText('Prompt'), 'text')
    await user.click(screen.getByLabelText(/Don't publish/))
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect(emitted().submit[0]).toEqual([
      { type: 'post-image', name: 'my-post', prompt: 'text', options: { noPost: true, imageOnly: false } },
    ])
  })

  it('offers the animation type, saved under prompts-animation, with no options', async () => {
    const user = userEvent.setup()
    const { emitted } = render(PromptForm)
    await user.click(screen.getByLabelText('Post (animation)'))
    expect(screen.queryByLabelText(/Don't publish/)).toBeNull()
    await user.type(screen.getByLabelText('Prompt name'), 'AI Video')
    expect(screen.getByText('prompts-animation/pending/ai-video.md')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Prompt'), 'text')
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect(emitted().submit[0]).toEqual([
      { type: 'post-animation', name: 'ai-video', prompt: 'text', options: { noPost: false, imageOnly: false } },
    ])
  })

  it('hides options for the video type', async () => {
    const user = userEvent.setup()
    render(PromptForm)
    await user.click(screen.getByLabelText('Post (video)'))
    expect(screen.queryByLabelText(/Don't publish/)).toBeNull()
    expect(screen.getByText(/has no options/)).toBeInTheDocument()
  })

  it('warns about other queued prompts', async () => {
    render(PromptForm)
    expect(await screen.findByText(/other prompt\(s\) already queued/)).toBeInTheDocument()
  })

  it('offers to resume interrupted prompts with the chosen options', async () => {
    const user = userEvent.setup()
    const { emitted } = render(PromptForm)
    expect(await screen.findByText(/stuck\.md/)).toBeInTheDocument()
    await user.click(screen.getByLabelText(/Don't publish/))
    await user.click(screen.getByRole('button', { name: 'Resume interrupted' }))
    expect(emitted().resume[0]).toEqual([{ type: 'post-image', options: { noPost: true, imageOnly: false } }])
  })

  it('disables resume while a run is in progress', async () => {
    render(PromptForm, { props: { disabled: true } })
    expect(await screen.findByRole('button', { name: 'Resume interrupted' })).toBeDisabled()
  })

  it.each(['Post (image)', 'Post (video)', 'Tip (image)'])('shows Resume interrupted for %s', async (label) => {
    const user = userEvent.setup()
    render(PromptForm)
    await user.click(screen.getByLabelText(label))
    expect(screen.getByRole('button', { name: 'Resume interrupted' })).toBeInTheDocument()
  })

  it('disables resume when nothing is interrupted', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ pending: [], interrupted: [] }))
    render(PromptForm)
    expect(await screen.findByText('Nothing interrupted or queued for this type.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resume interrupted' })).toBeDisabled()
  })

  it('lets queued prompts be run when nothing is interrupted', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ pending: ['isa.md'], interrupted: [] }))
    const user = userEvent.setup()
    const { emitted } = render(PromptForm)
    await user.click(await screen.findByRole('button', { name: 'Run queued prompts' }))
    expect(emitted().resume[0]).toEqual([{ type: 'post-image', options: { noPost: false, imageOnly: false } }])
  })
})
