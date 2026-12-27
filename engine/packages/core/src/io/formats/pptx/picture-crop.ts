import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { clipsChildren } from '@open-pencil/scene-graph/node-defaults'
import { isDrawnPaint } from '@open-pencil/scene-graph/paints'

import { nodeBox, type PPTXGeometryContext, type SlideBox } from './geometry'

/** Only bypass raster isolation when the visible area can be expressed by one
 * PowerPoint srcRect. Curved or rotated clipping frames still use the renderer. */
export function nativeCrop(graph: SceneGraph, node: SceneNode, frame: SceneNode) {
  if (
    node.parentId !== frame.id ||
    frame.cornerRadius ||
    frame.independentCorners ||
    frame.rotation ||
    node.rotation ||
    node.childIds.length ||
    node.type !== 'RECTANGLE'
  )
    return false
  if (
    node.cornerRadius ||
    node.independentCorners ||
    node.strokes.some(isDrawnPaint) ||
    node.effects.some((e) => e.visible)
  )
    return false
  const fills = node.fills.filter(isDrawnPaint)
  if (fills.length !== 1) return false
  const fill = fills[0]
  return (
    (fill.type === 'IMAGE' || fill.type === 'VIDEO') &&
    !!fill.imageHash &&
    graph.images.has(fill.imageHash) &&
    fill.imageScaleMode !== 'TILE' &&
    !fill.imageRotation
  )
}
type Crop = Record<string, number>
export function visiblePicture(
  ctx: PPTXGeometryContext,
  node: SceneNode,
  box: SlideBox,
  crop?: Crop
) {
  const frame = node.parentId ? ctx.graph.getNode(node.parentId) : null
  if (
    !frame ||
    frame.type === 'SLIDE' ||
    !clipsChildren(frame) ||
    !nativeCrop(ctx.graph, node, frame) ||
    box.rotate ||
    box.flipH
  )
    return { box, crop, clipped: false }
  const parent = nodeBox(ctx, frame)
  const x = Math.max(parent.x, box.x),
    y = Math.max(parent.y, box.y)
  const w = Math.min(parent.x + parent.w, box.x + box.w) - x
  const h = Math.min(parent.y + parent.h, box.y + box.h) - y
  if (w <= 0 || h <= 0) return null
  if (Math.abs(w - box.w) + Math.abs(h - box.h) < 1e-8) return { box, crop, clipped: false }
  const { l = 0, r = 0, t = 0, b = 0 } = crop ?? {}
  const dx = 100000 - l - r,
    dy = 100000 - t - b
  return {
    box: { ...box, x, y, w, h },
    crop: {
      l: Math.round(l + (dx * (x - box.x)) / box.w),
      t: Math.round(t + (dy * (y - box.y)) / box.h),
      r: Math.round(r + (dx * (box.x + box.w - x - w)) / box.w),
      b: Math.round(b + (dy * (box.y + box.h - y - h)) / box.h)
    },
    clipped: true
  }
}
