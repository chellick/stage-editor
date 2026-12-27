import type { VectorNetwork, VectorSegment } from '@open-pencil/scene-graph'
import type { Vector } from '@open-pencil/scene-graph/primitives'

const distance = (p: Vector, q: Vector) => Math.hypot(p.x - q.x, p.y - q.y)
const edgeCenter = (a: Vector, b: Vector) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

/** A butt cap joins the two parallels exactly at the original endpoint. */
function capAt(network: VectorNetwork, edge: VectorSegment, p: Vector, radius: number) {
  const a = network.vertices[edge.start],
    b = network.vertices[edge.end]
  const tolerance = Math.max(0.0005, radius * 0.00001)
  return (
    distance(edgeCenter(a, b), p) < tolerance && Math.abs(distance(a, b) - 2 * radius) < tolerance
  )
}

function startDirection(path: VectorNetwork) {
  const first = path.segments[0]
  if (!first) return
  const p = path.vertices[first.start]
  for (const s of path.segments) {
    const q = path.vertices[s.end]
    const vectors = [
      s.tangentStart,
      { x: q.x + s.tangentEnd.x - p.x, y: q.y + s.tangentEnd.y - p.y },
      { x: q.x - p.x, y: q.y - p.y }
    ]
    for (const v of vectors) if (Math.hypot(v.x, v.y) > 1e-8) return v
  }
}

/** Walk the requested side of Skia's simplified stroke between its end caps.
 * Keeping Skia's cubic handles gives curved open paths the same accuracy as closed offsets.
 * Reject a curl swallowed by its own stroke instead of manufacturing an invalid endpoint. */
export function parallelPath(
  path: VectorNetwork,
  band: VectorNetwork,
  offset: number
): VectorNetwork | null {
  const direction = startDirection(path)
  const last = path.segments.at(-1)
  if (!direction || !last) return null
  const a = path.vertices[path.segments[0].start],
    b = path.vertices[last.end]
  const radius = Math.abs(offset)
  for (const region of band.regions)
    for (const loop of region.loops) {
      const from = loop.findIndex((i) => capAt(band, band.segments[i], a, radius))
      const to = loop.findIndex((i) => capAt(band, band.segments[i], b, radius))
      if (from === -1 || to === -1 || from === to) continue
      const cap = band.segments[loop[from]]
      const end = band.vertices[cap.end]
      const normal = (end.x - a.x) * direction.y - (end.y - a.y) * direction.x
      const forward = normal * offset > 0
      const vertex = band.vertices[forward ? cap.end : cap.start]
      const vertices = [{ ...vertex }],
        segments: VectorSegment[] = []
      for (let n = 1; n < loop.length; n++) {
        const i = (from + (forward ? n : -n) + loop.length) % loop.length
        if (i === to) break
        const s = band.segments[loop[i]]
        const start = segments.length
        vertices.push({ ...band.vertices[forward ? s.end : s.start] })
        segments.push({
          start,
          end: start + 1,
          tangentStart: { ...(forward ? s.tangentStart : s.tangentEnd) },
          tangentEnd: { ...(forward ? s.tangentEnd : s.tangentStart) }
        })
      }
      if (segments.length) return { vertices, segments, regions: [] }
    }
  return null
}
