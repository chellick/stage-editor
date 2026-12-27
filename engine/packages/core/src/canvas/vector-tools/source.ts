import type { CanvasKit, Path } from '@open-pencil/canvaskit'
import type { SceneGraph, SceneNode, WindingRule } from '@open-pencil/scene-graph'

import { flattenSourcePath } from '#core/canvas/boolean'
import { curvePathData } from '#core/canvas/paths/svg-data'
import type { SkiaRenderer } from '#core/canvas/renderer/skia'
import { vectorNetworkToPath } from '#core/vector'

import type { OffsetContour } from './offset'

export function acceptsVectorOffset(node: SceneNode) {
  if (node.childIds.length || node.isMask || !node.visible || node.locked) return false
  if (node.type === 'VECTOR') return !!node.vectorNetwork?.segments.length
  return ['LINE', 'RECTANGLE', 'ROUNDED_RECTANGLE', 'ELLIPSE', 'POLYGON', 'STAR'].includes(
    node.type
  )
}

const winding = (ck: CanvasKit, path: Path): WindingRule =>
  path.getFillType().value === ck.FillType.EvenOdd.value ? 'EVENODD' : 'NONZERO'

/** Geometry in local axes. Each painted region is an independent operand, keeping
 * internal cuts, loose open segments and per-region paints through a vector edit. */
export function offsetContours(
  renderer: SkiaRenderer,
  graph: SceneGraph,
  node: SceneNode
): OffsetContour[] {
  if (!acceptsVectorOffset(node)) return []
  const ck = renderer.ck
  const network = node.type === 'VECTOR' ? node.vectorNetwork : null
  const paths: Path[] = []
  if (network) {
    for (const path of vectorNetworkToPath(ck, network, node.cornerRadius)) paths.push(path)
  } else {
    const source = flattenSourcePath(renderer, node, graph)
    if (source) paths.push(source)
  }
  try {
    const pieces: OffsetContour[] = []
    for (const [index, path] of paths.entries()) {
      const data = curvePathData(ck, path)
      const windingRule = winding(ck, path)
      const region = network?.regions[index]
      if (region || (!network && node.type !== 'LINE')) {
        pieces.push({ data, windingRule, closed: true, region })
        continue
      }
      for (const chain of data.split(/(?=M)/)) {
        if (chain) pieces.push({ data: chain, windingRule, closed: chain.endsWith('Z') })
      }
    }
    return pieces
  } finally {
    for (const path of paths) path.delete()
  }
}
