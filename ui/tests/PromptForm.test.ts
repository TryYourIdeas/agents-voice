import { render, screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PromptForm from '../app/components/PromptForm.vue'

beforeEach(() => {
  vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ queued: ['other.md'] }))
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
})
