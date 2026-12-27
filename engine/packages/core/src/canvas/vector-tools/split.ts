import type { CanvasKit, Path } from '@open-pencil/canvaskit'
import type { VectorNetwork, VectorRegion } from '@open-pencil/scene-graph'
import { copyVectorRegion } from '@open-pencil/scene-graph/copy'
import type { Vector } from '@open-pencil/scene-graph/primitives'

import { regionPath } from '#core/vector'

interface Ring {
  path: Path
  owner: number
  sample: Vector
  bounds: Float32Array
  area: number
  depth: number
}

function nested(ring: Ring, target: Ring) {
  const [x, y, right, bottom] = ring.bounds
  const [l, t, r, b] = target.bounds
  return (
    x >= l &&
    y >= t &&
    right <= r &&
    bottom <= b &&
    target.area > ring.area &&
    target.path.contains(ring.sample.x, ring.sample.y)
  )
}

/** Associate cut-outs with the immediately surrounding contour. Islands inside a
 * hole are visible shapes again. Only compare loops belonging to the same paint. */
function keepHoles(
  ck: CanvasKit,
  network: VectorNetwork,
  region: VectorRegion,
  join: (a: number, b: number) => void
) {
  if (region.loops.length < 2) return
  const rings: Ring[] = []
  try {
    for (const loop of region.loops) {
      const first = network.segments[loop[0]]
      if (!first) continue
      const path = regionPath(ck, network, { windingRule: region.windingRule, loops: [loop] })
      const bounds = path.computeTightBounds()
      const area = (bounds[2] - bounds[0]) * (bounds[3] - bounds[1])
      rings.push({
        path,
        owner: first.start,
        sample: network.vertices[first.start],
        area,
        bounds,
        depth: 0
      })
    }
    rings.sort((a, b) => b.area - a.area)
    let larger = -1
    for (let i = 1; i < rings.length; i++) {
      const ring = rings[i]
      if (rings[i - 1].area > ring.area) larger = i - 1
      for (let j = larger; j >= 0; j--) {
        const outer = rings[j]
        if (!nested(ring, outer)) continue
        ring.depth = outer.depth + 1
        if (ring.depth % 2 === 1 || region.windingRule === 'NONZERO') join(ring.owner, outer.owner)
        break
      }
    }
  } finally {
    for (const ring of rings) ring.path.delete()
  }
}

function components(network: VectorNetwork) {
  const parents = network.vertices.map((_, i) => i)
  function find(i: number) {
    let root = i
    while (parents[root] !== root) root = parents[root]
    while (i !== root) {
      const upstream = parents[i]
      parents[i] = root
      i = upstream
    }
    return root
  }
  function join(a: number, b: number) {
    const first = find(a),
      second = find(b)
    if (first !== second) parents[second] = first
  }
  for (const edge of network.segments) join(edge.start, edge.end)
  return { find, join }
}

/** Cheap applicability test shared by the Vector menu and Quick actions. */
export function hasSeparatePaths(network: VectorNetwork) {
  if (network.segments.length < 2) return false
  const { find } = components(network)
  const root = find(network.segments[0].start)
  return network.segments.some((segment) => find(segment.start) !== root)
}

/** Extract connected paths without going through SVG. Shared anchors, handles,
 * point properties, region paints and original segment order survive exactly. */
export function splitVectorNetwork(ck: CanvasKit, network: VectorNetwork, preserveHoles = true) {
  const { find, join } = components(network)
  if (preserveHoles) for (const region of network.regions) keepHoles(ck, network, region, join)
  const result = new Map<number, VectorNetwork>()
  const piece = (vertex: number) => {
    const key = find(vertex)
    let item = result.get(key)
    if (!item) {
      item = { vertices: [], segments: [], regions: [] }
      result.set(key, item)
    }
    return item
  }
  const vertices = network.vertices.map((v, i) => piece(i).vertices.push({ ...v }) - 1)
  const edges = network.segments.map(
    (s) =>
      piece(s.start).segments.push({
        start: vertices[s.start],
        end: vertices[s.end],
        tangentStart: { ...s.tangentStart },
        tangentEnd: { ...s.tangentEnd }
      }) - 1
  )
  for (const region of network.regions) {
    const byPiece = new Map<VectorNetwork, number[][]>()
    for (const loop of region.loops) {
      const edge = network.segments[loop[0]]
      if (!edge) continue
      const part = piece(edge.start)
      const loops = byPiece.get(part) ?? []
      loops.push(loop.map((index) => edges[index]))
      byPiece.set(part, loops)
    }
    for (const [part, loops] of byPiece) part.regions.push(copyVectorRegion(region, loops))
  }
  return [...result.values()].filter((piece) => piece.segments.length > 0)
}
