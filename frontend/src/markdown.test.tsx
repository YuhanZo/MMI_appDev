import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Markdown } from './markdown'

describe('Markdown', () => {
  it('runs the lines of a paragraph together', () => {
    const { container } = render(<Markdown text={'One line\nand the next'} />)
    expect(container.querySelector('p')?.innerHTML).toBe('One line and the next')
  })

  it('breaks a line that ends in two spaces', () => {
    const { container } = render(<Markdown text={'**Before:** Wrote tests  \n**After:** Wrote automated tests'} />)
    expect(container.querySelector('p')?.innerHTML).toBe('<strong>Before:</strong> Wrote tests<br><strong>After:</strong> Wrote automated tests')
  })
})
