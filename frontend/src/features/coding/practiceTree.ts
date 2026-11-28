import type { CodingProblemInfo } from '../../types'

// The coding practice tree: topics from basic (top) to advanced (bottom). `x` is the
// node's horizontal position in percent of the tree's width, `row` its level.
export interface TreeNode {
  id: string // a topic_id from the backend
  name: string // shown until the backend's problems give the topic's name
  x: number
  row: number
}

export const NODES: TreeNode[] = [
  { id: 'arrays-hashing', name: 'Arrays & Hashing', x: 50, row: 0 },
  { id: 'two-pointers', name: 'Two Pointers', x: 33, row: 1 },
  { id: 'stack', name: 'Stack', x: 67, row: 1 },
  { id: 'sliding-window', name: 'Sliding Window', x: 16, row: 2 },
  { id: 'binary-search', name: 'Binary Search', x: 50, row: 2 },
  { id: 'linked-list', name: 'Linked List', x: 84, row: 2 },
  { id: 'trees', name: 'Trees', x: 50, row: 3 },
  { id: 'heap', name: 'Heap / Priority Queue', x: 16, row: 4 },
  { id: 'backtracking', name: 'Backtracking', x: 50, row: 4 },
  { id: 'graphs', name: 'Graphs', x: 84, row: 4 },
  { id: 'intervals-greedy', name: 'Intervals & Greedy', x: 16, row: 5 },
  { id: 'dp-1d', name: '1-D Dynamic Programming', x: 50, row: 5 },
  { id: 'dp-2d', name: '2-D Dynamic Programming', x: 67, row: 6 },
]

// [from, to]: `from` is worth learning before `to`.
export const EDGES: [string, string][] = [
  ['arrays-hashing', 'two-pointers'],
  ['arrays-hashing', 'stack'],
  ['two-pointers', 'sliding-window'],
  ['two-pointers', 'binary-search'],
  ['two-pointers', 'linked-list'],
  ['sliding-window', 'trees'],
  ['binary-search', 'trees'],
  ['linked-list', 'trees'],
  ['trees', 'heap'],
  ['trees', 'backtracking'],
  ['trees', 'graphs'],
  ['heap', 'intervals-greedy'],
  ['backtracking', 'dp-1d'],
  ['dp-1d', 'dp-2d'],
  ['graphs', 'dp-2d'],
]

export const ROWS = Math.max(...NODES.map((n) => n.row)) + 1

export type TopicState = 'done' | 'started' | 'todo'

export interface TopicProgress {
  name: string
  problems: CodingProblemInfo[]
  solved: number
  state: TopicState // done: every problem solved; started: some solved or attempted
}

const DIFFICULTIES = ['Easy', 'Medium', 'Hard']
const difficultyRank = (d: string) => (DIFFICULTIES.includes(d) ? DIFFICULTIES.indexOf(d) : DIFFICULTIES.length)

/** Each topic's problems, easiest first, and how far along it is. */
export function topicProgress(problems: CodingProblemInfo[]): Map<string, TopicProgress> {
  const topics = new Map<string, TopicProgress>()
  for (const node of NODES) topics.set(node.id, { name: node.name, problems: [], solved: 0, state: 'todo' })
  for (const p of problems) {
    const topic = topics.get(p.topic_id)
    if (!topic) continue
    topic.name = p.topic
    topic.problems.push(p)
    if (p.solved) topic.solved += 1
  }
  for (const topic of topics.values()) {
    topic.problems.sort((a, b) => difficultyRank(a.difficulty) - difficultyRank(b.difficulty))
    if (topic.problems.length > 0 && topic.solved === topic.problems.length) topic.state = 'done'
    else if (topic.solved > 0 || topic.problems.some((p) => p.best_score !== null)) topic.state = 'started'
  }
  return topics
}

/**
 * The topic to practice next: the first one, top to bottom, that isn't done and whose
 * prerequisites all are. Null once everything is done.
 */
export function suggestedTopic(topics: Map<string, TopicProgress>): string | null {
  const ordered = [...NODES].sort((a, b) => a.row - b.row || a.x - b.x)
  for (const node of ordered) {
    if (topics.get(node.id)?.state === 'done') continue
    const before = EDGES.filter(([, to]) => to === node.id).map(([from]) => from)
    if (before.every((id) => topics.get(id)?.state === 'done')) return node.id
  }
  return null
}
