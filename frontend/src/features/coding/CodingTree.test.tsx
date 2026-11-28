import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CodingProblemInfo } from '../../types'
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
    render(<CodingTree starting={false} error="" onStart={vi.fn()} />)

    const arrays = await screen.findByRole('button', { name: 'Arrays & Hashing, 1 of 1 solved' })
    expect(arrays).toHaveClass('done')
    const twoPointers = screen.getByRole('button', { name: 'Two Pointers, 0 of 1 solved, suggested next' })
    expect(twoPointers).toHaveClass('started', 'suggested')
    expect(within(twoPointers).getByText('Next')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Stack, 0 of 1 solved' })).toHaveClass('todo')
    expect(screen.getByText('of 3 problems solved', { exact: false })).toHaveTextContent('1 of 3 problems solved')
    expect(screen.getByText('Shared progress', { exact: false })).toBeInTheDocument() // no accounts yet
  })

  it('opens on the suggested topic and starts its problem', async () => {
    mockProblems()
    const onStart = vi.fn()
    const user = userEvent.setup()
    render(<CodingTree starting={false} error="" onStart={onStart} />)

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
    render(<CodingTree starting={false} error="" onStart={onStart} />)

    await user.click(await screen.findByRole('button', { name: /^Stack,/ }))
    const panel = screen.getByRole('complementary', { name: 'Stack problems' })
    expect(within(panel).getByText('Not tried yet', { exact: false })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Stack,/ })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: /^Graphs,/ }))
    expect(screen.getByText('No problems in this topic yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start interview' })).toBeDisabled()
  })
})
