import { describe, expect, it } from 'vitest'
import { clampOffset, clampZoom, cropRect, MAX_ZOOM, scaleOf } from './avatarCrop'

const WIDE = { width: 800, height: 400 }

describe('avatarCrop', () => {
  it('fills the viewport with the shorter side at zoom 1', () => {
    expect(scaleOf(WIDE, 200, 1)).toBe(0.5) // 400 px tall -> 200 px
    expect(scaleOf(WIDE, 200, 2)).toBe(1)
  })

  it('crops the centered square at zoom 1 with no offset', () => {
    expect(cropRect(WIDE, 200, 1, { x: 0, y: 0 })).toEqual({ x: 200, y: 0, size: 400 })
  })

  it('crops a smaller square when zoomed in, moved with the picture', () => {
    // Zoom 2: 1 screen px = 1 picture px. Moving the picture 50 px right shows more of its left.
    expect(cropRect(WIDE, 200, 2, { x: 50, y: 0 })).toEqual({ x: 250, y: 100, size: 200 })
  })

  it('never lets the viewport show past the picture', () => {
    // Zoom 1: the picture is 400x200 on screen, so it can move 100 px sideways and not at all up or down.
    expect(clampOffset({ x: 500, y: -30 }, WIDE, 200, 1)).toEqual({ x: 100, y: 0 })
    expect(clampOffset({ x: -500, y: 30 }, WIDE, 200, 1)).toEqual({ x: -100, y: 0 })
    const rect = cropRect(WIDE, 200, 1, clampOffset({ x: -500, y: 0 }, WIDE, 200, 1))
    expect(rect.x + rect.size).toBe(WIDE.width) // right edge, not beyond
  })

  it('keeps zoom between 1 and the maximum', () => {
    expect(clampZoom(0.2)).toBe(1)
    expect(clampZoom(99)).toBe(MAX_ZOOM)
  })
})
