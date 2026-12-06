import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CodingProblemInfo } from '../../types'
import { account } from '../../test/account'
import CodingTree from './CodingTree'

const p = (id: string, topic_id: string, topic: string, best: number | null): CodingProblemInfo => ({
  id,
  title: `${topic} problem`,
  difficulty: 'Easy',
  topic_id,
  topic,
  statement: '',
  best_score: best,
  solved: best !== null && best >= 7,
})

const PROBLEMS = [
  p('budget-pair', 'arrays-hashing', 'Arrays & Hashing', 8),
  p('sorted-squares', 'two-pointers', 'Two Pointers', 5),
  p('matching-brackets', 'stack', 'Stack', null),
]

function mockProblems() {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(PROBLEMS), { status: 200 })))
}

afterEach(() => vi.unstubAllGlobals())

describe('CodingTree', () => {
  it('lights up solved topics and points to the next one', async () => {
    mockProblems()
    render(<CodingTree starting={false} error="" onStart={vi.fn()} />, { wrapper: account() })

    const arrays = await screen.findByRole('button', { name: 'Arrays & Hashing, 1 of 1 solved' })
    expect(arrays).toHaveClass('done')
    const twoPointers = screen.getByRole('button', { name: 'Two Pointers, 0 of 1 solved, suggested next' })
    expect(twoPointers).toHaveClass('started', 'suggested')
    expect(within(twoPointers).getByText('Next')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Stack, 0 of 1 solved' })).toHaveClass('todo')
  })

  it('opens on the suggested topic and starts its problem', async () => {
    mockProblems()
    const onStart = vi.fn()
    const user = userEvent.setup()
    render(<CodingTree starting={false} error="" onStart={onStart} />, { wrapper: account() })

    const panel = await screen.findByRole('complementary', { name: 'Two Pointers problems' })
    expect(within(panel).getByText('Best 5/10', { exact: false })).toBeInTheDocument()
    expect(within(panel).queryByLabelText('Language')).not.toBeInTheDocument() // chosen in the interview
    await user.click(within(panel).getByRole('button', { name: 'Start interview' }))
    expect(onStart).toHaveBeenCalledWith('sorted-squares', 'python')
  })

  it('shows another topic when its node is clicked', async () => {
    mockProblems()
    const onStart = vi.fn()
    const user = userEvent.setup()
    render(<CodingTree starting={false} error="" onStart={onStart} />, { wrapper: account() })

    await user.click(await screen.findByRole('button', { name: /^Stack,/ }))
    const panel = screen.getByRole('complementary', { name: 'Stack problems' })
    expect(within(panel).getByText('Not tried yet', { exact: false })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Stack,/ })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: /^Graphs,/ }))
    expect(screen.getByText('No problems in this topic yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start interview' })).toBeDisabled()
  })

  it('selects the first unsolved problem of a topic, and still allows redoing a solved one', async () => {
    const problems = [
      { ...p('first', 'stack', 'Stack', 9), difficulty: 'Easy' },
      { ...p('second', 'stack', 'Stack', null), difficulty: 'Medium' },
      { ...p('third', 'stack', 'Stack', null), difficulty: 'Hard' },
    ]
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(problems), { status: 200 })))
    const onStart = vi.fn()
    const user = userEvent.setup()
    render(<CodingTree starting={false} error="" onStart={onStart} />, { wrapper: account() })

    await user.click(await screen.findByRole('button', { name: /^Stack,/ }))
    await user.click(screen.getByRole('button', { name: 'Start interview' }))
    expect(onStart).toHaveBeenLastCalledWith('second', 'python')

    await user.click(screen.getAllByRole('radio')[0])
    await user.click(screen.getByRole('button', { name: 'Start interview' }))
    expect(onStart).toHaveBeenLastCalledWith('first', 'python')
  })

  it('says next to the progress that scores are shared', async () => {
    mockProblems()
    render(<CodingTree starting={false} error="" onStart={vi.fn()} />, { wrapper: account() })
    const panel = await screen.findByRole('complementary', { name: /problems$/ })
    expect(within(panel).getByText('(shared)')).toHaveAttribute('title', expect.stringContaining('shared by everyone'))
  })
})
