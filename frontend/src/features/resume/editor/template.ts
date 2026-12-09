import type { CareerProfile } from '../../profile/profileStorage'

/** A Typst string literal: the profile's text can't break out of it as markup or code. */
export function typstString(text: string): string {
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ')}"`
}

/**
 * The first draft the editor opens with: a one-page resume in Typst, with what the profile
 * already knows filled in at the top and placeholders for the rest. Written for this app.
 */
export function starterTemplate(profile: CareerProfile | null): string {
  const p = profile
  const school = [p?.major, p?.university].filter(Boolean).join(', ')
  const skills = p?.skills.length ? p.skills.join(', ') : 'Python, Java, SQL, React, Git'
  return `// Your resume in Typst. Edit on the left; the preview updates as you type.
// Typst basics: https://typst.app/docs/tutorial/
// Lines starting with // are comments and don't show up.

#let name = ${typstString(p?.name || 'Your Name')}
#let contact = (${typstString(p?.preferredLocation || 'City, State')}, "you@example.com", "linkedin.com/in/you", "github.com/you")
#let school = ${typstString(school || 'B.S. Computer Science, Your University')}
#let graduation = ${typstString(p?.graduationYear ? `Expected May ${p.graduationYear}` : 'Expected May 2027')}
#let skills = ${typstString(skills)}

#set page(paper: "us-letter", margin: (x: 0.7in, y: 0.6in))
#set text(font: "Libertinus Serif", size: 10.5pt)
#set par(justify: true, leading: 0.55em)

// A section title with a rule under it.
#let section(title) = {
  v(8pt)
  text(size: 12pt, weight: "bold", upper(title))
  v(-7pt)
  line(length: 100%, stroke: 0.6pt)
}

// One entry: title and place on the left, dates on the right, then the details.
#let entry(title, place, dates, details) = {
  grid(columns: (1fr, auto), [*#title* #h(4pt) _#place _], dates)
  details
}

#align(center)[
  #text(size: 20pt, weight: "bold", name) \\
  #contact.join([ #sym.bar.v ])
]

#section("Education")
#entry(school, "", graduation)[
  - Relevant coursework: Data Structures, Algorithms, Databases, Software Engineering
]

#section("Experience")
#entry("Software Engineer Intern", "Company Name", "May 2026 – Aug 2026")[
  - Built a feature that ... used by ... people
  - Improved ... by ...%, measured with ...
]

#section("Projects")
#entry("Project Name", "Python, React", "2026")[
  - What it does, what you built, and the result
]

#section("Skills")
*Technical:* #skills
`
}
