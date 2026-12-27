import type { CanvasKit, Path } from '@open-pencil/canvaskit'
import type { StrokeJoin, VectorNetwork, VectorRegion, WindingRule } from '@open-pencil/scene-graph'
import { computeAccurateBounds } from '@open-pencil/scene-graph/geometry'
import { parseSVGPath } from '@open-pencil/scene-graph/parse-path'
import { mergeVectorNetworks, vectorNetworkPaths } from '@open-pencil/scene-graph/vector-network'

import { curvePathData } from '#core/canvas/paths/svg-data'

import { contourBatches } from './batches'
import { parallelPath } from './open'

export interface VectorOffset {
  distance: number
  join: StrokeJoin
  miterLimit: number
}

export interface OffsetContour {
  data: string
  windingRule: WindingRule
  closed: boolean
  region?: VectorRegion
}

const winding = (ck: CanvasKit, path: Path): WindingRule =>
  path.getFillType().value === ck.FillType.EvenOdd.value ? 'EVENODD' : 'NONZERO'

function stroke(ck: CanvasKit, outline: Path, settings: VectorOffset) {
  const joins = {
    ROUND: ck.StrokeJoin.Round,
    BEVEL: ck.StrokeJoin.Bevel,
    MITER: ck.StrokeJoin.Miter
  }
  return outline.makeStroked({
    width: Math.abs(settings.distance) * 2,
    cap: ck.StrokeCap.Butt,
    join: joins[settings.join],
    miter_limit: settings.miterLimit,
    precision: 4
  })
}

function singleOffset(ck: CanvasKit, part: OffsetContour, settings: VectorOffset) {
  const source = ck.Path.MakeFromSVGString(part.data)
  if (!source) return null
  const dispose: Path[] = [source]
  try {
    source.setFillType(part.windingRule === 'EVENODD' ? ck.FillType.EvenOdd : ck.FillType.Winding)
    const contour = part.closed ? ck.Path.MakeFromOp(source, source, ck.PathOp.Union) : source
    if (!contour) return null
    if (contour !== source) dispose.push(contour)
    const band = stroke(ck, contour, settings)
    if (!band) return null
    dispose.push(band)
    const op = settings.distance > 0 ? ck.PathOp.Union : ck.PathOp.Difference
    const result = part.closed
      ? ck.Path.MakeFromOp(contour, band, op)
      : ck.Path.MakeFromOp(band, band, ck.PathOp.Union)
    if (!result) return null
    dispose.push(result)
    const data = curvePathData(ck, result)
    const network = parseSVGPath(data, winding(ck, result))
    if (!part.closed) return parallelPath(parseSVGPath(part.data), network, settings.distance)
    for (const region of network.regions) {
      if (part.region?.fills) region.fills = part.region.fills
      if (part.region?.fillStyleId) region.fillStyleId = part.region.fillStyleId
    }
    return network
  } finally {
    for (const path of dispose) path.delete()
  }
}

function batchedOffset(ck: CanvasKit, part: OffsetContour, settings: VectorOffset) {
  const batches = contourBatches(ck, part, settings)
  if (batches.length === 1) return singleOffset(ck, part, settings)
  const results: VectorNetwork[] = []
  for (const data of batches) {
    const network = singleOffset(ck, { ...part, data }, settings)
    if (!network) return null
    if (network.segments.length) results.push(network)
  }
  const combined = mergeVectorNetworks(results)
  if (combined.regions.length > 1) {
    const loops = combined.regions.flatMap((region) => region.loops)
    combined.regions = [{ ...combined.regions[0], loops }]
  }
  return combined
}

export type OffsetResult =
  | { status: 'ok'; network: VectorNetwork }
  | { status: 'failed' | 'empty' | 'invalid' }

/** Positive distances grow solids and shrink holes. A negative distance removes
 * the stroke from the source area, allowing necks to separate and tiny islands to vanish. */
export function offsetVector(
  ck: CanvasKit,
  parts: OffsetContour[],
  settings: VectorOffset
): OffsetResult {
  const { distance, miterLimit } = settings
  if (
    !Number.isFinite(distance) ||
    Math.abs(distance) > 10000 ||
    !Number.isFinite(miterLimit) ||
    miterLimit < 1 ||
    miterLimit > 1000
  )
    return { status: 'invalid' }
  const changed: VectorNetwork[] = []
  for (const part of parts) {
    const network =
      distance === 0 ? parseSVGPath(part.data, part.windingRule) : batchedOffset(ck, part, settings)
    if (!network) return { status: 'failed' }
    if (network.segments.length) changed.push(network)
  }
  if (!changed.length) return { status: 'empty' }
  const network = mergeVectorNetworks(changed)
  const box = computeAccurateBounds(network)
  if (![box.x, box.y, box.width, box.height].every(Number.isFinite)) return { status: 'failed' }
  return { status: 'ok', network }
}

export function contourPreview(network: VectorNetwork) {
  return vectorNetworkPaths(network).map(({ data, windingRule }) => ({
    data,
    windingRule,
    closed: windingRule !== 'NONE'
  }))
}
