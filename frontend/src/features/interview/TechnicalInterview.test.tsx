import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TechnicalInterview, { TAB_KEY } from './TechnicalInterview'

// Stand-ins: these tests are about the tabs, not what's inside them.
vi.mock('./InterviewWorkspace', () => ({
  default: ({ launchRequest }: { launchRequest?: { company: string } | null }) => (
    <p>Question interview{launchRequest ? ` for ${launchRequest.company}` : ''}</p>
  ),
}))
const codingLoaded = vi.fn()
vi.mock('../coding/CodingInterview', () => ({
  default: () => {
    codingLoaded()
    return <p>Coding practice page</p>
  },
}))

const props = { onTryOtherMode: vi.fn() }

beforeEach(() => localStorage.clear())
afterEach(() => vi.clearAllMocks())

describe('TechnicalInterview', () => {
  it('opens on General questions and loads coding practice only when its tab is chosen', async () => {
    const user = userEvent.setup()
    render(<TechnicalInterview {...props} />)

    expect(screen.getByRole('tab', { name: 'General questions' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Question interview')).toBeVisible()
    expect(codingLoaded).not.toHaveBeenCalled()

    await user.click(screen.getByRole('tab', { name: 'Coding practice' }))
    expect(await screen.findByText('Coding practice page')).toBeVisible()
    expect(screen.getByRole('tab', { name: 'Coding practice' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Question interview')).not.toBeVisible() // kept, just hidden
  })

  it('remembers the chosen tab', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<TechnicalInterview {...props} />)
    await user.click(screen.getByRole('tab', { name: 'Coding practice' }))
    expect(localStorage.getItem(TAB_KEY)).toBe('coding')
    unmount()

    render(<TechnicalInterview {...props} />)
    expect(await screen.findByText('Coding practice page')).toBeVisible()
  })

  it('switches to General questions when an interview is started from a job', async () => {
    localStorage.setItem(TAB_KEY, 'coding')
    const { rerender } = render(<TechnicalInterview {...props} />)
    expect(await screen.findByText('Coding practice page')).toBeVisible()

    rerender(<TechnicalInterview {...props} launchRequest={{ nonce: 1, company: 'Aivana', position: 'Engineer' }} />)
    expect(screen.getByText('Question interview for Aivana')).toBeVisible()
    expect(screen.getByRole('tab', { name: 'General questions' })).toHaveAttribute('aria-selected', 'true')
  })

  it('moves between tabs with the arrow keys', async () => {
    const user = userEvent.setup()
    render(<TechnicalInterview {...props} />)

    await user.click(screen.getByRole('tab', { name: 'General questions' }))
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'Coding practice' })).toHaveFocus()
    expect(screen.getByRole('tab', { name: 'Coding practice' })).toHaveAttribute('aria-selected', 'true')
  })
})
