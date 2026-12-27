import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import Matrix, { type Mat3 } from '@open-pencil/scene-graph/matrix'
import { clipsChildren } from '@open-pencil/scene-graph/node-defaults'
import type { Size } from '@open-pencil/scene-graph/primitives'

export function box({ width: w, height: h }: Size) {
  return [0, 0, w, 0, w, h, 0, h]
}

function planes(source: number[], mask: number[], outside?: number[][]) {
  // Sutherland–Hodgman clips the real rotated shape. Rectangular clips
  // remain convex under affine transforms including a reflected parent.
  let area = 0
  for (let i = 0; i < mask.length; i += 2) {
    const j = (i + 2) % mask.length
    area += mask[i] * mask[j + 1] - mask[j] * mask[i + 1]
  }
  if (Math.abs(area) < 0.000001) return []
  let points = source
  for (let i = 0; i < mask.length && points.length >= 6; i += 2) {
    const j = (i + 2) % mask.length
    const px = mask[i],
      py = mask[i + 1],
      dx = mask[j] - px,
      dy = mask[j + 1] - py
    const side = (x: number, y: number) => Math.sign(area) * (dx * (y - py) - dy * (x - px))
    const next: number[] = []
    const removed: number[] = []
    let ax = points.at(-2) ?? 0,
      ay = points.at(-1) ?? 0
    let d = side(ax, ay)
    for (let k = 0; k < points.length; k += 2) {
      const bx = points[k],
        by = points[k + 1]
      const e = side(bx, by)
      if (d >= 0 !== e >= 0) {
        const t = d / (d - e)
        const x = ax + t * (bx - ax),
          y = ay + t * (by - ay)
        next.push(x, y)
        if (outside) removed.push(x, y)
      }
      if (e >= 0) next.push(bx, by)
      else if (outside) removed.push(bx, by)
      ax = bx
      ay = by
      d = e
    }
    if (outside && removed.length >= 6) outside.push(removed)
    points = next
  }
  return points.length >= 6 ? points : []
}

export function clipPolygon(source: number[], mask: number[]) {
  return planes(source, mask).map((n) => Math.round(n * 100) / 100)
}

export function toLocal(graph: SceneGraph, node: SceneNode) {
  return Matrix.invert(getWorldMatrix(node, graph)) ?? Matrix.identity()
}

export function polygon(graph: SceneGraph, node: SceneNode, base: Mat3) {
  return Matrix.mapPoints(Matrix.multiply(base, getWorldMatrix(node, graph)), box(node))
}

export function ancestorClip(graph: SceneGraph, node: SceneNode) {
  const basis = toLocal(graph, node)
  let mask = box(node)
  let parent = node.parentId && graph.getNode(node.parentId)
  let walked = 0
  while (parent && parent.type !== 'SLIDE' && ++walked <= graph.nodes.size) {
    if (clipsChildren(parent)) mask = clipPolygon(mask, polygon(graph, parent, basis))
    parent = parent.parentId && graph.getNode(parent.parentId)
  }
  return mask
}

export function cssClip(points: number[]) {
  const pairs: string[] = []
  for (let i = 0; i < points.length; i += 2) pairs.push(points[i] + 'px ' + points[i + 1] + 'px')
  return 'polygon(' + pairs.join(',') + ')'
}

/** Leave real holes for overlying, completely opaque slide objects. Splitting
 * the visible polygons instead of toggling one even-odd mask also handles
 * overlaps between two foreground objects. Translucent content still shows
 * the active screen underneath it. Limit fragmentation on pathological decks. */
export function prototypeClip(
  graph: SceneGraph,
  node: SceneNode,
  skip?: { has(id: string): boolean }
) {
  const basis = toLocal(graph, node)
  const clip = ancestorClip(graph, node)
  if (!clip.length) return ''
  let pieces = [clip]
  let current: SceneNode | undefined = node
  for (let depth = 0; current && current.parentId && depth < 128; depth++) {
    const parent: SceneNode | undefined = graph.getNode(current.parentId)
    if (!parent) break
    for (const id of parent.childIds.slice(parent.childIds.indexOf(current.id) + 1)) {
      if (skip?.has(id)) continue
      const top = graph.getNode(id)
      if (!top || !opaqueRectangle(top)) continue
      const above = polygon(graph, top, basis)
      if (!planes(clip, above).length) continue
      const updated: number[][] = []
      for (const piece of pieces) {
        const removed: number[][] = []
        if (planes(piece, above, removed).length) {
          for (const part of removed) updated.push(part)
        } else updated.push(piece)
      }
      if (!updated.length) return ''
      if (updated.length > 128) return cssClip(clip)
      pieces = updated
    }
    if (parent.type === 'SLIDE') break
    current = parent
  }
  if (pieces.length === 1) return cssClip(pieces[0])
  return (
    'path("' +
    pieces
      .map((points) => 'M' + points.map((n) => Math.round(n * 100) / 100).join(' ') + 'Z')
      .join(' ') +
    '")'
  )
}

function opaqueRectangle(node: SceneNode) {
  if (
    !node.visible ||
    node.opacity < 1 ||
    node.cornerRadius ||
    node.independentCorners ||
    node.isMask
  )
    return false
  if (node.width < 1 || node.height < 1 || (node.type !== 'RECTANGLE' && node.type !== 'FRAME'))
    return false
  return node.fills.some(
    (f) => f.visible && f.opacity === 1 && f.type === 'SOLID' && f.color.a === 1
  )
}
