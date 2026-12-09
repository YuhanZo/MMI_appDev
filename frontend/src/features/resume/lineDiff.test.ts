import { describe, expect, it } from 'vitest'
import { lineDiff } from './lineDiff'

describe('lineDiff', () => {
  it('keeps the lines both share and marks the rest', () => {
    expect(lineDiff('Name\nPython\nJava', 'Name\nPython, Go\nJava\nAWS')).toEqual([
      { kind: 'same', text: 'Name' },
      { kind: 'removed', text: 'Python' },
      { kind: 'added', text: 'Python, Go' },
      { kind: 'same', text: 'Java' },
      { kind: 'added', text: 'AWS' },
    ])
  })

  it('handles text that is all new or all gone', () => {
    expect(lineDiff('', 'One')).toEqual([{ kind: 'removed', text: '' }, { kind: 'added', text: 'One' }])
    expect(lineDiff('Same', 'Same')).toEqual([{ kind: 'same', text: 'Same' }])
  })
})
