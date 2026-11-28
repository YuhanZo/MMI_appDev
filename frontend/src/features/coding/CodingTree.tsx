import { useEffect, useMemo, useState } from 'react'
import * as api from '../../api'
import { Icon } from '../../icons'
import type { CodingLanguage, CodingProblemInfo } from '../../types'
import { EDGES, NODES, ROWS, suggestedTopic, topicProgress, type TopicProgress } from './practiceTree'

const ROW_HEIGHT = 84 // px between levels of the tree
const NODE_HALF_HEIGHT = 22
// Interviews start in Python; the language can be changed inside the interview.
const START_LANGUAGE: CodingLanguage = 'python'

function stateLabel(topic: TopicProgress, suggested: boolean): string {
  const count = `${topic.solved} of ${topic.problems.length} solved`
  return suggested ? `${count}, suggested next` : count
}

/** The tree: topics from basic to advanced, lit up as their problems are solved. */
function Tree({
  topics,
  selected,
  suggested,
  onSelect,
}: {
  topics: Map<string, TopicProgress>
  selected: string
  suggested: string | null
  onSelect: (id: string) => void
}) {
  const height = ROWS * ROW_HEIGHT
  const centerY = (row: number) => row * ROW_HEIGHT + ROW_HEIGHT / 2
  const byId = new Map(NODES.map((n) => [n.id, n]))

  return (
    <div className="practice-tree" style={{ height }}>
      <svg className="practice-tree-lines" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden="true">
        {EDGES.map(([from, to]) => {
          const a = byId.get(from)!
          const b = byId.get(to)!
          const y1 = centerY(a.row) + NODE_HALF_HEIGHT
          const y2 = centerY(b.row) - NODE_HALF_HEIGHT
          const mid = (y1 + y2) / 2
          const lit = topics.get(from)?.state === 'done'
          return (
            <path
              key={`${from}-${to}`}
              className={lit ? 'lit' : ''}
              d={`M ${a.x} ${y1} C ${a.x} ${mid}, ${b.x} ${mid}, ${b.x} ${y2}`}
              vectorEffect="non-scaling-stroke"
            />
          )
        })}
      </svg>
      {NODES.map((node) => {
        const topic = topics.get(node.id)!
        const share = topic.problems.length ? topic.solved / topic.problems.length : 0
        const isSuggested = node.id === suggested
        return (
          <button
            key={node.id}
            type="button"
            className={`practice-node ${topic.state}${node.id === selected ? ' selected' : ''}${isSuggested ? ' suggested' : ''}`}
            style={{ left: `${node.x}%`, top: centerY(node.row) }}
            aria-pressed={node.id === selected}
            aria-label={`${topic.name}, ${stateLabel(topic, isSuggested)}`}
            onClick={() => onSelect(node.id)}
          >
            {isSuggested && <span className="practice-node-next">Next</span>}
            <span className="practice-node-name">{topic.name}</span>
            <span className="practice-node-bar" aria-hidden="true">
              <span style={{ width: `${share * 100}%` }} />
            </span>
          </button>
        )
      })}
    </div>
  )
}

/**
 * Coding practice's start page: the topic tree, and for the chosen topic its problems,
 * a language and Start. A problem counts as solved from an overall score of 7.
 */
export default function CodingTree({
  starting,
  error,
  onStart,
}: {
  starting: boolean
  error: string
  onStart: (problemId: string | null, language: CodingLanguage) => void
}) {
  const [problems, setProblems] = useState<CodingProblemInfo[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [picked, setPicked] = useState<string | null>(null) // topic the user clicked
  const [chosenProblem, setChosenProblem] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    api
      .getCodingProblems()
      .then((list) => current && setProblems(list))
      .catch((e) => current && setLoadError(`Couldn't load the problems: ${String(e)}`))
    return () => {
      current = false
    }
  }, [])

  const topics = useMemo(() => topicProgress(problems ?? []), [problems])
  const suggested = useMemo(() => suggestedTopic(topics), [topics])
  const selected = picked ?? suggested ?? NODES[0].id
  const topic = topics.get(selected)!
  const problem = topic.problems.find((p) => p.id === chosenProblem) ?? topic.problems[0]
  const solvedCount = (problems ?? []).filter((p) => p.solved).length

  function selectTopic(id: string) {
    setPicked(id)
    setChosenProblem(null)
  }

  return (
    <section className="coding-setup" aria-label="Coding Practice Setup">
      <div className="coding-setup-intro">
        <h1>Coding practice</h1>
        <p>
          Work down the tree from the basics: pick a topic, solve its problem while you talk it through with an AI
          interviewer, and the topic lights up once you score 7 or more. The code isn't run.
        </p>
      </div>

      {loadError && <p className="coding-error" role="alert">{loadError}</p>}
      {problems === null && !loadError && <p className="coding-muted">Loading problems…</p>}

      {problems && (
        <div className="practice-layout">
          <div className="practice-tree-frame">
            <p className="practice-summary">
              <strong>{solvedCount}</strong> of {problems.length} problems solved
              <span title="There are no accounts yet, so scores are saved on the server and shared by everyone using it.">
                {' · '}Shared progress: everyone using this server sees the same scores
              </span>
            </p>
            <Tree topics={topics} selected={selected} suggested={suggested} onSelect={selectTopic} />
          </div>

          <aside className="practice-panel" aria-label={`${topic.name} problems`}>
            <h2>{topic.name}</h2>
            <p className="coding-muted">
              {stateLabel(topic, selected === suggested)}
            </p>
            {topic.problems.length === 0 ? (
              <p className="coding-muted">No problems in this topic yet.</p>
            ) : (
              <fieldset className="practice-problems">
                <legend className="visually-hidden">Problem</legend>
                {topic.problems.map((p) => (
                  <label key={p.id} className={`coding-problem${problem?.id === p.id ? ' selected' : ''}`}>
                    <input
                      type="radio"
                      name="coding-problem"
                      checked={problem?.id === p.id}
                      onChange={() => setChosenProblem(p.id)}
                    />
                    <span className="coding-problem-title">
                      {p.solved && <Icon name="check" size={16} />}
                      {p.title}
                    </span>
                    <span className="coding-problem-meta">
                      <span className={`coding-difficulty ${p.difficulty.toLowerCase()}`}>{p.difficulty}</span>
                      {' · '}
                      {p.best_score === null ? 'Not tried yet' : `Best ${p.best_score}/10`}
                    </span>
                  </label>
                ))}
              </fieldset>
            )}

            <div className="practice-actions">
              <button
                type="button"
                className="btn-filled"
                disabled={!problem || starting}
                onClick={() => problem && onStart(problem.id, START_LANGUAGE)}
              >
                {starting ? 'Starting…' : 'Start interview'}
              </button>
            </div>
            {error && <p className="coding-error" role="alert">{error}</p>}
          </aside>
        </div>
      )}
    </section>
  )
}
