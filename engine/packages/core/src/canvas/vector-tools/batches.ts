import type { CanvasKit } from '@open-pencil/canvaskit'
import { parseSVGPath } from '@open-pencil/scene-graph/parse-path'

import type { OffsetContour, VectorOffset } from './offset'

interface Cell {
  x: number
  y: number
  right: number
  bottom: number
  index: number
  data: string
}
function axisAligned(data: string) {
  if (/[CQSTAcqsta]/.test(data)) return false
  const { segments, vertices } = parseSVGPath(data)
  return segments.every(
    ({ start, end }) =>
      vertices[start].x === vertices[end].x || vertices[start].y === vertices[end].y
  )
}
function cells(ck: CanvasKit, loops: string[], options: VectorOffset) {
  const boxes: Cell[] = []
  const distance = Math.max(0, options.distance)
  const grow = options.join === 'MITER' ? distance * options.miterLimit : distance
  for (const [index, data] of loops.entries()) {
    const path = ck.Path.MakeFromSVGString(data)
    if (!path) return
    try {
      const [x, y, right, bottom] = path.computeTightBounds()
      const pad = grow === distance || axisAligned(data) ? distance : grow
      boxes.push({ x: x - pad, y: y - pad, right: right + pad, bottom: bottom + pad, index, data })
    } finally {
      path.delete()
    }
  }
  return boxes
}

/** Skia's path operations compare all contour pairs. Keep any potentially
 * interacting set together, including nested holes and sharp miter extents.
 * Distant sets, common in icon sheets and text outlines, can be processed
 * in small independent batches without altering fill or winding semantics. */
export function contourBatches(
  ck: CanvasKit,
  part: OffsetContour,
  options: VectorOffset
): string[] {
  if (!part.closed || part.data.length < 400) return [part.data]
  const loops = part.data.split(/(?=M)/)
  if (loops.length < 32) return [part.data]
  const boxes = cells(ck, loops, options)
  if (!boxes) return [part.data]
  const parent = boxes.map((_, i) => i)
  function root(i: number) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  const active = new Set<Cell>()
  boxes.sort((a, b) => a.x - b.x)
  for (const box of boxes) {
    for (const other of active) {
      if (other.right < box.x) {
        active.delete(other)
        continue
      }
      if (other.bottom < box.y || other.y > box.bottom) continue
      parent[root(other.index)] = root(box.index)
    }
    active.add(box)
  }
  const sets = new Map<number, string[]>()
  for (const box of boxes) {
    const key = root(box.index)
    const lines = sets.get(key) ?? []
    lines.push(box.data)
    sets.set(key, lines)
  }
  if (sets.size < 2) return [part.data]
  const result: string[] = []
  let batch: string[] = []
  for (const group of sets.values()) {
    if (batch.length && batch.length + group.length > 8) {
      result.push(batch.join(''))
      batch = []
    }
    batch = batch.concat(group)
  }
  if (batch.length) result.push(batch.join(''))
  return result
}
