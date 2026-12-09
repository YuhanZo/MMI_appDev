import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { account } from '../../test/account'
import TechnicalInterview, { TAB_KEY } from './TechnicalInterview'

// Stand-ins: these tests are about the tabs, not what's inside them.
vi.mock('./InterviewWorkspace', () => ({
  default: ({ launchRequest, tabs }: { launchRequest?: { company: string } | null; tabs?: ReactNode }) => (
    <>
      <h1>Question card</h1>
      {tabs}
      <p>Question interview{launchRequest ? ` for ${launchRequest.company}` : ''}</p>
    </>
  ),
}))
const codingLoaded = vi.fn()
vi.mock('../coding/CodingInterview', () => ({
  default: ({ header, tabs }: { header?: ReactNode; tabs?: ReactNode }) => {
    codingLoaded()
    return (
      <>
        {header}
        {tabs}
        <p>Coding practice page</p>
      </>
    )
  },
}))

const props = { onTryOtherMode: vi.fn() }

beforeEach(() => localStorage.clear())
afterEach(() => vi.clearAllMocks())

describe('TechnicalInterview', () => {
  it('opens on General questions and loads coding practice only when its tab is chosen', async () => {
    const user = userEvent.setup()
    render(<TechnicalInterview {...props} />, { wrapper: account({ user: null }) })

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
    const { unmount } = render(<TechnicalInterview {...props} />, { wrapper: account({ user: null }) })
    await user.click(screen.getByRole('tab', { name: 'Coding practice' }))
    expect(localStorage.getItem(TAB_KEY)).toBe('coding')
    unmount()

    render(<TechnicalInterview {...props} />, { wrapper: account({ user: null }) })
    expect(await screen.findByText('Coding practice page')).toBeVisible()
  })

  it('switches to General questions when an interview is started from a job', async () => {
    localStorage.setItem(TAB_KEY, 'coding')
    const { rerender } = render(<TechnicalInterview {...props} />, { wrapper: account({ user: null }) })
    expect(await screen.findByText('Coding practice page')).toBeVisible()

    rerender(<TechnicalInterview {...props} launchRequest={{ nonce: 1, company: 'Aivana', position: 'Engineer' }} />)
    expect(screen.getByText('Question interview for Aivana')).toBeVisible()
    expect(screen.getByRole('tab', { name: 'General questions' })).toHaveAttribute('aria-selected', 'true')
  })

  it('moves between tabs with the arrow keys', async () => {
    const user = userEvent.setup()
    render(<TechnicalInterview {...props} />, { wrapper: account({ user: null }) })

    await user.click(screen.getByRole('tab', { name: 'General questions' }))
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'Coding practice' })).toHaveFocus()
    expect(screen.getByRole('tab', { name: 'Coding practice' })).toHaveAttribute('aria-selected', 'true')
  })

  it("puts the page's card above the tabs, in either form", async () => {
    const user = userEvent.setup()
    render(<TechnicalInterview {...props} />, { wrapper: account({ user: null }) })
    const above = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    expect(above(screen.getByRole('heading', { name: 'Question card' }), screen.getByRole('tablist'))).toBe(true)

    await user.click(screen.getByRole('tab', { name: 'Coding practice' }))
    await screen.findByText('Coding practice page')
    expect(screen.getAllByRole('tablist')).toHaveLength(1) // only the visible form shows them
    const card = screen.getByRole('heading', { name: /Technical\s*Interview/ })
    expect(above(card, screen.getByRole('tablist'))).toBe(true)
    expect(screen.getByLabelText('Problems solved')).toHaveTextContent('—') // signed out: no numbers
  })
})
