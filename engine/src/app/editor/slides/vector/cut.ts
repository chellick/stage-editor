import { splitSegmentAt } from '@open-pencil/core/vector'
import type { VectorNetwork } from '@open-pencil/scene-graph'
import { cloneVectorNetwork } from '@open-pencil/scene-graph/copy'

/** Opening an anchor duplicates its position for each incident curve. Handles
 * remain relative to that position. Only the loops actually opened lose their fill. */
export function cutPath(
  network: VectorNetwork,
  selectedPoints: Iterable<number>,
  selectedEdges: Iterable<number>
) {
  let next = cloneVectorNetwork(network)
  const cuts = new Set(selectedPoints)
  const edges = [...selectedEdges].filter((i) => Boolean(next.segments[i]))
  for (const i of edges) {
    cuts.delete(next.segments[i].start)
    cuts.delete(next.segments[i].end)
  }
  for (const i of edges) {
    const split = splitSegmentAt(next, i, 0.5)
    next = split.network
    cuts.add(split.newVertexIndex)
  }
  const seen = new Set<number>(),
    broken = new Set<number>()
  function endpoint(i: number) {
    if (!cuts.has(i)) return i
    if (!seen.has(i)) {
      seen.add(i)
      return i
    }
    broken.add(i)
    next.vertices[i] = { ...next.vertices[i], handleMirroring: 'NONE' }
    return next.vertices.push({ ...next.vertices[i] }) - 1
  }
  for (const edge of next.segments) {
    edge.start = endpoint(edge.start)
    edge.end = endpoint(edge.end)
  }
  if (!broken.size) return null
  next.regions = next.regions.flatMap((region) => {
    const loops = region.loops.filter(
      (loop) =>
        !loop.some((i) => {
          const edge = next.segments[i]
          return (
            edge &&
            (broken.has(edge.start) ||
              broken.has(edge.end) ||
              edge.start >= network.vertices.length + edges.length ||
              edge.end >= network.vertices.length + edges.length)
          )
        })
    )
    return loops.length ? [{ ...region, loops }] : []
  })
  return next
}
