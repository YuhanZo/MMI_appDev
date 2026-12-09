import { describe, expect, it } from 'vitest'
import { SAMPLE_PROFILE } from '../../../test/account'
import { starterTemplate, typstString } from './template'

describe('typstString', () => {
  it('keeps quotes, backslashes and markup inside the string', () => {
    expect(typstString('Ada "the" Lovelace')).toBe('"Ada \\"the\\" Lovelace"')
    expect(typstString('C:\\temp')).toBe('"C:\\\\temp"')
    expect(typstString('#import "x"\n*bold*')).toBe('"#import \\"x\\" *bold*"')
  })
})

describe('starterTemplate', () => {
  it('fills in what the profile knows', () => {
    const source = starterTemplate(SAMPLE_PROFILE)
    expect(source).toContain('#let name = "Demo User"')
    expect(source).toContain('#let school = "BS Computer Science, The Ohio State University"')
    expect(source).toContain('#let graduation = "Expected May 2027"')
    expect(source).toContain('#let skills = "Python, Java, React"')
    expect(source).toContain('"Columbus, OH"')
  })

  it('uses placeholders without a profile', () => {
    const source = starterTemplate(null)
    expect(source).toContain('#let name = "Your Name"')
    expect(source).toContain('#set text(font: "Libertinus Serif"') // the font we serve
  })

  it("can't be broken out of by what the profile says", () => {
    const source = starterTemplate({ ...SAMPLE_PROFILE, name: 'X" + read("/etc/passwd") + "' })
    expect(source).toContain('#let name = "X\\" + read(\\"/etc/passwd\\") + \\""')
  })
})
