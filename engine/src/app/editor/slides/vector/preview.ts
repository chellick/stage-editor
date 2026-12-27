import { contourPreview } from '@open-pencil/core/canvas'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import {
  computeAccurateBounds,
  transformedRectBounds,
  unionVisualBounds,
  visualBoundsToRect
} from '@open-pencil/scene-graph/geometry'

import type { VectorSession, VectorPreview } from './actions'

const palette = ['#ff5c16', '#0d99ff', '#14ae5c', '#9747ff', '#f24879', '#db9d06']
/** Keep the preview in page orientation even for mirrored paths in rotated frames. */
export function previewScene(session: VectorSession, preview: VectorPreview) {
  let piece = 0
  type Bounds = ReturnType<typeof transformedRectBounds>
  const bounds: Bounds[] = []
  const shapes = []
  let open = false
  for (const [index, target] of session.targets.entries()) {
    const { node, contours } = target
    const matrix = getWorldMatrix(node, session.graph)
    const [a, c, x, b, d, y] = matrix
    const transform = { a, b, c, d, e: x, f: y }
    bounds.push(
      transformedRectBounds(matrix, { x: 0, y: 0, width: node.width, height: node.height })
    )
    open ||= contours.some((s) => !s.closed)
    const parts = preview.status === 'ok' ? (preview.plans[index]?.parts ?? []) : []
    const paths = []
    for (const network of parts) {
      const paint = palette[session.mode === 'split' ? piece % palette.length : 0]
      bounds.push(transformedRectBounds(matrix, computeAccurateBounds(network)))
      for (const path of contourPreview(network)) paths.push({ ...path, paint, piece })
      piece++
    }
    const points = session.mode === 'simplify' ? node.vectorNetwork?.vertices : undefined
    const anchors = points ? parts[0]?.vertices : undefined
    shapes.push({
      transform,
      source: contours.map((s) => s.data).join(''),
      paths,
      points: points && points.length <= 600 ? points : [],
      anchors: anchors && anchors.length <= 600 ? anchors : []
    })
  }
  const merged = bounds.reduce<Bounds | null>(unionVisualBounds, null)
  const box = merged ? visualBoundsToRect(merged) : { x: 0, y: 0, width: 1, height: 1 }
  const pad = Math.max(1, box.width * 0.06, box.height * 0.12)
  const viewBox = {
    x: box.x - pad,
    y: box.y - pad,
    width: box.width + 2 * pad,
    height: box.height + 2 * pad
  }
  return { shapes, viewBox, piece, open }
}
