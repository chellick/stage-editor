import type { Fill, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { blurSigma } from '@open-pencil/scene-graph/blur'
import { colorToHex8, convertColor } from '@open-pencil/scene-graph/color'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import Matrix from '@open-pencil/scene-graph/matrix'
import { clipsChildren } from '@open-pencil/scene-graph/node-defaults'
import { readMediaAppearance } from '@open-pencil/scene-graph/slides'

import { cropTransform } from '@/app/editor/slides/media/crop'
import { box, clipPolygon, cssClip, toLocal } from '@/app/editor/slides/prototype/geometry'

import { toneCurves } from './tones'

function radii(node: SceneNode) {
  const values = node.independentCorners
    ? [node.topLeftRadius, node.topRightRadius, node.bottomRightRadius, node.bottomLeftRadius]
    : [node.cornerRadius, node.cornerRadius, node.cornerRadius, node.cornerRadius]
  return values.map((value) => Math.max(0, Math.min(value, node.width / 2, node.height / 2)))
}
function outline(node: SceneNode) {
  const corners = radii(node)
  if (!corners.some(Boolean)) return box(node)
  const points: number[] = []
  for (const [index, r] of corners.entries()) {
    const x = index === 1 || index === 2 ? node.width - r : r
    const y = index >= 2 ? node.height - r : r
    for (let i = 0; i <= (r ? 8 : 0); i++) {
      const angle = Math.PI * (1 + index / 2 + i / 16)
      points.push(x + r * Math.cos(angle), y + r * Math.sin(angle))
    }
  }
  return points
}
/** Keep the moving element inside every rotated ancestor in the slide.
 * Clip geometry is in the local coordinates used by the video's CSS transform. */
function polygon(graph: SceneGraph, node: SceneNode) {
  let parent = node.parentId ? graph.getNode(node.parentId) : null
  let points = box(node)
  const inverse = toLocal(graph, node)
  let clipped = false
  while (parent && parent.type !== 'SLIDE') {
    if (clipsChildren(parent)) {
      const local = Matrix.multiply(inverse, getWorldMatrix(parent, graph))
      points = clipPolygon(points, Matrix.mapPoints(local, outline(parent)))
      if (!points.length) return 'inset(100%)'
      clipped = true
    }
    parent = parent.parentId ? graph.getNode(parent.parentId) : null
  }
  return clipped ? cssClip(points) : undefined
}
function filters(fill: Fill | undefined, blur: number) {
  const result: string[] = []
  const values = fill?.filters
  if (values?.contrast) result.push('contrast(' + Math.max(0, 1 + values.contrast) + ')')
  if (values?.saturation) result.push('saturate(' + Math.max(0, 1 + values.saturation) + ')')
  if (blur) result.push('blur(' + blurSigma(blur) + 'px)')
  return result.join(' ') || undefined
}
export function movingPaint(graph: SceneGraph, node: SceneNode, hash: string, opacity: number) {
  const fill = node.fills.find(
    (f) => f.visible && (f.type === 'VIDEO' ? f.videoHash === hash : f.imageHash === hash)
  )
  const appearance = fill && readMediaAppearance(node, fill)
  const tint = appearance?.overlay
  const crop = fill?.imageScaleMode === 'CROP' ? fill.imageTransform : undefined
  return {
    opacity: opacity * (fill?.opacity ?? 1),
    window: polygon(graph, node),
    corners:
      node.type === 'ELLIPSE'
        ? '50%'
        : radii(node)
            .map((r) => r + 'px')
            .join(' '),
    tint: tint?.a
      ? colorToHex8(convertColor(tint, graph.documentColorSpace, 'srgb', 'map'))
      : undefined,
    filter: filters(fill, appearance?.blur ?? 0),
    curves: toneCurves(fill?.filters),
    crop: cropTransform(crop, node.width, node.height),
    turn: !crop ? fill?.imageRotation : undefined
  }
}
