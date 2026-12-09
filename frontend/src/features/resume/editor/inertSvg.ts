/** The SVG without anything that could run: scripts and on… attributes are removed in an
 * inert <template> before it is shown. */
export function inertSvg(svg: string): DocumentFragment {
  const template = document.createElement('template')
  template.innerHTML = svg
  template.content.querySelectorAll('script').forEach((el) => el.remove())
  template.content.querySelectorAll('*').forEach((el) => {
    for (const { name } of [...el.attributes]) if (/^on/i.test(name)) el.removeAttribute(name)
  })
  return template.content
}
