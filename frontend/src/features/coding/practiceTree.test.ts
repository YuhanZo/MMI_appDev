import { describe, expect, it } from 'vitest'
import type { CodingProblemInfo } from '../../types'
import { EDGES, NODES, suggestedTopic, topicProgress } from './practiceTree'

const problem = (id: string, topic_id: string, best: number | null = null): CodingProblemInfo => ({
  id,
  title: id,
  difficulty: 'Easy',
  topic_id,
  topic: topic_id,
  statement: '',
  best_score: best,
  solved: best !== null && best >= 7,
})

// One unsolved problem per topic, plus the given scores.
const all = (scores: Record<string, number> = {}) => NODES.map((n) => problem(`p-${n.id}`, n.id, scores[n.id] ?? null))

describe('practiceTree', () => {
  it('only links topics that exist, always from a higher level to a lower one', () => {
    const row = new Map(NODES.map((n) => [n.id, n.row]))
    for (const [from, to] of EDGES) {
      expect(row.has(from) && row.has(to)).toBe(true)
      expect(row.get(from)!).toBeLessThan(row.get(to)!)
    }
  })

  it('marks a topic done when all its problems are solved, started when any was tried', () => {
    const topics = topicProgress([
      problem('a', 'arrays-hashing', 8),
      problem('b', 'two-pointers', 9),
      problem('c', 'two-pointers', 5),
      problem('d', 'stack', 4),
      problem('e', 'trees'),
    ])
    expect(topics.get('arrays-hashing')!.state).toBe('done')
    expect(topics.get('two-pointers')).toMatchObject({ state: 'started', solved: 1 })
    expect(topics.get('stack')!.state).toBe('started') // tried, scored below 7
    expect(topics.get('trees')!.state).toBe('todo')
    expect(topics.get('graphs')!.problems).toEqual([]) // known topic with no problems yet
  })

  it('lists a topic\'s problems easiest first', () => {
    const hard = { ...problem('h', 'stack'), difficulty: 'Hard' }
    const medium = { ...problem('m', 'stack'), difficulty: 'Medium' }
    const easy = { ...problem('e', 'stack'), difficulty: 'Easy' }
    expect(topicProgress([hard, easy, medium]).get('stack')!.problems.map((p) => p.id)).toEqual(['e', 'm', 'h'])
  })

  it('suggests the first topic, top to bottom, whose prerequisites are all done', () => {
    expect(suggestedTopic(topicProgress(all()))).toBe('arrays-hashing')
    expect(suggestedTopic(topicProgress(all({ 'arrays-hashing': 8 })))).toBe('two-pointers')
    expect(suggestedTopic(topicProgress(all({ 'arrays-hashing': 8, 'two-pointers': 7 })))).toBe('stack')
    const upToLevel1 = { 'arrays-hashing': 8, 'two-pointers': 7, stack: 9 }
    expect(suggestedTopic(topicProgress(all(upToLevel1)))).toBe('sliding-window')
    // Trees needs all three of the level above it.
    const twoOfThree = { ...upToLevel1, 'sliding-window': 8, 'binary-search': 8 }
    expect(suggestedTopic(topicProgress(all(twoOfThree)))).toBe('linked-list')
    expect(suggestedTopic(topicProgress(all(Object.fromEntries(NODES.map((n) => [n.id, 10])))))).toBeNull()
  })
})
