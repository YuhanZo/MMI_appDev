/** The math behind the photo editor: a square viewport over a picture that can be moved
 * and zoomed, but never so far that the viewport shows past the picture's edge. */

export const OUTPUT_SIZE = 256 // the uploaded photo is OUTPUT_SIZE x OUTPUT_SIZE
export const MIN_ZOOM = 1
export const MAX_ZOOM = 4

export interface Size {
  width: number
  height: number
}

export interface Offset {
  x: number // how far the picture's center is from the viewport's center, in screen px
  y: number
}

/** Screen pixels per picture pixel: at zoom 1 the picture's shorter side fills the viewport. */
export function scaleOf(image: Size, viewport: number, zoom: number): number {
  return (viewport / Math.min(image.width, image.height)) * zoom
}

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

/** Keeps the viewport covered: the picture can't be moved past its edges. */
export function clampOffset(offset: Offset, image: Size, viewport: number, zoom: number): Offset {
  const scale = scaleOf(image, viewport, zoom)
  const maxX = Math.max(0, (image.width * scale - viewport) / 2)
  const maxY = Math.max(0, (image.height * scale - viewport) / 2)
  const clamp = (v: number, max: number) => Math.min(max, Math.max(-max, v)) || 0 // no -0
  return { x: clamp(offset.x, maxX), y: clamp(offset.y, maxY) }
}

/** The part of the picture inside the viewport, in picture pixels (a square). */
export function cropRect(image: Size, viewport: number, zoom: number, offset: Offset) {
  const scale = scaleOf(image, viewport, zoom)
  const size = viewport / scale
  return {
    x: image.width / 2 - (viewport / 2 + offset.x) / scale,
    y: image.height / 2 - (viewport / 2 + offset.y) / scale,
    size,
  }
}
