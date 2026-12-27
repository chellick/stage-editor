import type { Path } from '@open-pencil/canvaskit'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import TransformMatrix from '@open-pencil/scene-graph/matrix'
import { clipsChildren } from '@open-pencil/scene-graph/node-defaults'
import { isDrawnPaint } from '@open-pencil/scene-graph/paints'
import { addRegionToPath } from '@open-pencil/scene-graph/paths'
import type { Vector } from '@open-pencil/scene-graph/primitives'

import { tracePath } from '#core/canvas/paths/verbs'
import { getCanvasKit } from '#core/canvaskit'
import { vectorNetworkToPath } from '#core/vector'

import { nativeCrop } from './picture-crop'
import { editableVector, trace } from './vector'

/** One flat colour can be intersected with its rectangular parent without changing the paint. */
export function vectorCrop(node: SceneNode, frame: SceneNode) {
  if (
    node.type !== 'VECTOR' ||
    node.parentId !== frame.id ||
    node.rotation ||
    node.flipX ||
    node.flipY ||
    frame.cornerRadius ||
    frame.independentCorners ||
    !clipsChildren(frame) ||
    !editableVector(node) ||
    node.effects.some((e) => e.visible)
  )
    return false
  return simpleVectorPaint(node, frame)
}
function simpleVectorPaint(node: SceneNode, frame: SceneNode) {
  const fills = node.fills.filter(isDrawnPaint),
    strokes = node.strokes.filter(isDrawnPaint)
  if (fills.length + strokes.length !== 1 || (fills[0] ?? strokes[0]).type !== 'SOLID') return false
  const stroke = strokes[0]
  if (stroke && (stroke.dashPattern?.length || stroke.align !== 'CENTER' || stroke.weight <= 0))
    return false
  if (!node.vectorNetwork || node.vectorNetwork.regions.length > 1) return false
  const inset = (stroke?.weight ?? 0) / 2
  return (
    node.x < inset ||
    node.y < inset ||
    node.x + node.width > frame.width - inset ||
    node.y + node.height > frame.height - inset
  )
}

/** Adjacent tiles can meet at a single point. Intersect each rectangle separately
 * to keep a corner contact from becoming a self-intersecting outline in Office. */
function tiles(node: SceneNode, frame: SceneNode) {
  const net = node.vectorNetwork
  const region = net?.regions[0]
  if (
    !net ||
    !region ||
    region.windingRule !== 'NONZERO' ||
    !region.loops.every((loop) => loop.length === 4)
  )
    return
  const rects = trace((sink) => addRegionToPath(sink, region, net.segments, net.vertices))
  for (const path of rects) {
    if (!path.closed || path.edges.length !== 4) return
    let previous = path.start
    for (const { end, cp1 } of path.edges) {
      if (cp1 || (end.x !== previous.x && end.y !== previous.y)) return
      previous = end
    }
    for (const point of [path.start, ...path.edges.map((e) => e.end)]) {
      point.x = Math.max(0, Math.min(frame.width, point.x + node.x))
      point.y = Math.max(0, Math.min(frame.height, point.y + node.y))
    }
  }
  return rects.filter(
    ({ start, edges }) => start.x !== edges[1].end.x && start.y !== edges[1].end.y
  )
}

/** Convert the *visible* band, including the half-width at each border, to a single
 * editable freeform. This also handles the last, partial row of a repeating pattern. */
export async function clippedArtwork(graph: SceneGraph, node: SceneNode) {
  const frame = node.parentId ? graph.getNode(node.parentId) : undefined
  if (!frame || !node.vectorNetwork || !vectorCrop(node, frame)) return
  const ink = node.strokes.find(isDrawnPaint)
  const shown = {
    ...node,
    x: 0,
    y: 0,
    width: frame.width,
    height: frame.height,
    fills: ink ? [ink] : node.fills,
    strokes: []
  }
  const outline = (!ink ? tiles(node, frame) : undefined) ?? (await intersect(node, frame))
  return outline ? { shown, outline } : null
}
async function intersect(node: SceneNode, frame: SceneNode) {
  if (!node.vectorNetwork) return null
  const ck = await getCanvasKit()
  const paths = vectorNetworkToPath(ck, node.vectorNetwork, node.cornerRadius)
  const builder = new ck.PathBuilder()
  builder.addRect(ck.XYWHRect(-node.x, -node.y, frame.width, frame.height))
  const mask = builder.detachAndDelete()
  const ink = node.strokes.find(isDrawnPaint)
  const dispose: Path[] = [mask, ...paths]
  try {
    if (paths.length !== 1) return null
    const base = paths[0]
    const path = ink
      ? base.makeStroked({ width: ink.weight, cap: ck.StrokeCap.Butt, join: ck.StrokeJoin.Miter })
      : base
    if (!path) return null
    if (ink) dispose.push(path)
    const result = ck.Path.MakeFromOp(path, mask, ck.PathOp.Intersect)
    if (!result) return null
    dispose.push(result)
    const winding = result.makeAsWinding()
    if (winding) dispose.push(winding)
    const outline = trace((sink) => tracePath(ck, winding ?? result, sink))
    for (const shape of outline) {
      const offset = (v: Vector) => {
        v.x += node.x
        v.y += node.y
      }
      offset(shape.start)
      for (const edge of shape.edges) {
        offset(edge.end)
        if (edge.cp1) offset(edge.cp1)
        if (edge.cp2) offset(edge.cp2)
      }
    }
    return outline
  } finally {
    for (const path of dispose) path.delete()
  }
}

const CLIP_EPSILON_PX = 0.5
/** True when `node` clips and some descendant actually reaches past its bounds. */
export function clipsOverflowingContent(graph: SceneGraph, node: SceneNode): boolean {
  if (!clipsChildren(node) || !['FRAME', 'GROUP', 'SECTION'].includes(node.type)) return false
  const toNodeSpace = TransformMatrix.invert(getWorldMatrix(node, graph))
  if (!toNodeSpace) return false

  const pending = [...node.childIds]
  while (pending.length > 0) {
    const childId = pending.pop()
    const child = childId ? graph.getNode(childId) : undefined
    if (!child?.visible) continue
    const local = TransformMatrix.multiply(toNodeSpace, getWorldMatrix(child, graph))
    const corners = TransformMatrix.mapPoints(local, [
      0,
      0,
      child.width,
      0,
      child.width,
      child.height,
      0,
      child.height
    ])
    for (let i = 0; i < corners.length; i += 2) {
      const outsideX = corners[i] < -CLIP_EPSILON_PX || corners[i] > node.width + CLIP_EPSILON_PX
      const outsideY =
        corners[i + 1] < -CLIP_EPSILON_PX || corners[i + 1] > node.height + CLIP_EPSILON_PX
      if ((outsideX || outsideY) && !nativeCrop(graph, child, node) && !vectorCrop(child, node))
        return true
    }
    if (!clipsChildren(child)) for (const childId of child.childIds) pending.push(childId)
  }
  return false
}
