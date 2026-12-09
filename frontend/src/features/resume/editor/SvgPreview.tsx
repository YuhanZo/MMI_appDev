import { useEffect, useRef } from 'react'
import { inertSvg } from './inertSvg'

// Inside the shadow root, so these can't affect the page and the page can't affect them.
const PAGE_STYLE = `<style>
  :host { display: block; }
  svg { display: block; width: 100%; height: auto; background: #fff; box-shadow: 0 2px 10px rgb(0 0 0 / 0.18); }
</style>`

/**
 * The renderer's SVG, in a shadow root: it carries global styles (they hid the page's own
 * icons when inlined), and the shadow root keeps them to itself.
 */
export default function SvgPreview({ svg, label }: { svg: string; label: string }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = host.current
    if (!el) return
    const root = el.shadowRoot ?? el.attachShadow({ mode: 'open' })
    root.innerHTML = PAGE_STYLE
    root.append(inertSvg(svg))
  }, [svg])
  return <div ref={host} role="img" aria-label={label} className="typst-svg" />
}
