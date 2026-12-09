import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import {
  clampOffset,
  clampZoom,
  cropRect,
  MAX_ZOOM,
  MIN_ZOOM,
  OUTPUT_SIZE,
  scaleOf,
  type Offset,
  type Size,
} from './avatarCrop'

const VIEWPORT = 240 // the round frame, in screen px
const KEY_STEP = 10 // px an arrow key moves the picture

/** Draws the framed part of the picture onto an OUTPUT_SIZE square and returns it as a JPEG. */
function renderCrop(image: HTMLImageElement, size: Size, zoom: number, offset: Offset): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  canvas.width = OUTPUT_SIZE
  canvas.height = OUTPUT_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.resolve(null)
  ctx.fillStyle = '#ffffff' // transparent PNGs would otherwise turn black in a JPEG
  ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE)
  const r = cropRect(size, VIEWPORT, zoom, offset)
  ctx.drawImage(image, r.x, r.y, r.size, r.size, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
}

/**
 * Frames a chosen picture for the profile photo: drag it (or use the arrow keys) and zoom
 * it (slider, mouse wheel or two fingers) inside the round frame. Save calls `onSave` with
 * the cropped photo; the dialog's owner closes it once that resolves, and its error shows
 * here if it throws.
 */
export default function AvatarEditor({
  file,
  onSave,
  onClose,
}: {
  file: File
  onSave: (photo: Blob) => Promise<void>
  onClose: () => void
}) {
  const titleId = useId()
  // Made in the effect, not during render: StrictMode runs effects twice, and a URL made
  // once would already be revoked by the first cleanup.
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    const made = URL.createObjectURL(file)
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [file])

  const image = useRef<HTMLImageElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<Size | null>(null)
  const [zoom, setZoomValue] = useState(MIN_ZOOM)
  const [offset, setOffset] = useState<Offset>({ x: 0, y: 0 })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  // Read inside listeners that outlive a render (the wheel listener, pointer moves).
  const state = useRef({ size, zoom })
  state.current = { size, zoom }

  function zoomTo(next: number) {
    const { size: s } = state.current
    if (!s) return
    const z = clampZoom(next)
    state.current.zoom = z
    setZoomValue(z)
    setOffset((o) => clampOffset(o, s, VIEWPORT, z))
  }

  function moveBy(dx: number, dy: number) {
    const { size: s, zoom: z } = state.current
    if (!s) return
    setOffset((o) => clampOffset({ x: o.x + dx, y: o.y + dy }, s, VIEWPORT, z))
  }

  // The wheel zooms. Added by hand: React's wheel listener is passive, so it can't stop
  // the page behind the dialog from scrolling.
  useEffect(() => {
    const el = frame.current
    if (!el) return
    function onWheel(e: WheelEvent) {
      e.preventDefault()
      zoomTo(state.current.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
    // zoomTo reads everything through `state`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // One pointer drags; two pinch to zoom.
  const pointers = useRef(new Map<number, { x: number; y: number }>())

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture?.(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const all = pointers.current
    const prev = all.get(e.pointerId)
    if (!prev) return
    const next = { x: e.clientX, y: e.clientY }
    if (all.size === 1) {
      moveBy(next.x - prev.x, next.y - prev.y)
    } else if (all.size === 2) {
      const [other] = [...all.entries()].filter(([id]) => id !== e.pointerId).map(([, p]) => p)
      const before = Math.hypot(prev.x - other.x, prev.y - other.y)
      const after = Math.hypot(next.x - other.x, next.y - other.y)
      if (before > 0) zoomTo(state.current.zoom * (after / before))
    }
    all.set(e.pointerId, next)
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId)
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-KEY_STEP, 0],
      ArrowRight: [KEY_STEP, 0],
      ArrowUp: [0, -KEY_STEP],
      ArrowDown: [0, KEY_STEP],
    }
    if (moves[e.key]) {
      e.preventDefault()
      moveBy(...moves[e.key])
    } else if (e.key === '+' || e.key === '=') {
      zoomTo(zoom + 0.1)
    } else if (e.key === '-') {
      zoomTo(zoom - 0.1)
    }
  }

  async function save() {
    if (!size || !image.current) return
    setSaving(true)
    setError('')
    try {
      const photo = await renderCrop(image.current, size, zoom, offset)
      if (!photo) throw new Error("this browser couldn't crop the picture")
      await onSave(photo)
    } catch (err) {
      setError(`Couldn't save the photo: ${err instanceof Error ? err.message : String(err)}`)
      setSaving(false)
    }
  }

  const scale = size ? scaleOf(size, VIEWPORT, zoom) : 0

  return (
    <div className="modal-backdrop" onKeyDown={(e) => e.key === 'Escape' && !saving && onClose()}>
      <div className="modal avatar-editor" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>Profile photo</h2>
        <p className="avatar-editor-hint">Drag to move, zoom to fit, then save.</p>

        <div
          ref={frame}
          className="avatar-editor-frame"
          style={{ width: VIEWPORT, height: VIEWPORT }}
          tabIndex={0}
          role="group"
          aria-label="Photo position: drag, or use the arrow keys"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
        >
          {url && (
            <img
              ref={image}
              src={url}
              alt="Your photo"
              draggable={false}
              onLoad={(e) =>
                setSize({
                  width: e.currentTarget.naturalWidth,
                  height: e.currentTarget.naturalHeight,
                })
              }
              onError={() => setError("Couldn't open that picture. Try a PNG, JPEG or WebP image.")}
              style={
                size
                  ? {
                      width: size.width * scale,
                      height: size.height * scale,
                      transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px)`,
                    }
                  : { visibility: 'hidden' }
              }
            />
          )}
          <span className="avatar-editor-ring" aria-hidden="true" />
        </div>

        <label className="avatar-editor-zoom">
          Zoom
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            disabled={!size}
            onChange={(e) => zoomTo(Number(e.target.value))}
          />
        </label>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="btn-outline" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn-filled" onClick={() => void save()} disabled={!size || saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}
