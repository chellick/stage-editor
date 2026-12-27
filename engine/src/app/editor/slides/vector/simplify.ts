import { splitCubicAt, type CubicPoints } from '@open-pencil/core/vector'
import type { VectorNetwork, VectorSegment, VectorVertex } from '@open-pencil/scene-graph'
import { copyVectorRegion } from '@open-pencil/scene-graph/copy'
import type { Vector } from '@open-pencil/scene-graph/primitives'

const zero = () => ({ x: 0, y: 0 })
const distance = (p: Vector, q: Vector) => Math.hypot(q.x - p.x, q.y - p.y)
const minus = (p: Vector, q: Vector) => ({ x: p.x - q.x, y: p.y - q.y })
const add = (p: Vector, q: Vector, t = 1) => ({ x: p.x + q.x * t, y: p.y + q.y * t })
const straight = (s: VectorSegment) =>
  !(s.tangentStart.x || s.tangentStart.y || s.tangentEnd.x || s.tangentEnd.y)
function reverse(s: VectorSegment): VectorSegment {
  return { start: s.end, end: s.start, tangentStart: s.tangentEnd, tangentEnd: s.tangentStart }
}
function line(p0: Vector, p3: Vector): CubicPoints {
  const v = minus(p3, p0)
  return { p0, cp1: add(p0, v, 1 / 3), cp2: add(p0, v, 2 / 3), p3 }
}
function cubic(vertices: VectorVertex[], s: VectorSegment): CubicPoints {
  const p0 = vertices[s.start],
    p3 = vertices[s.end]
  return straight(s)
    ? line(p0, p3)
    : { p0, cp1: add(p0, s.tangentStart), cp2: add(p3, s.tangentEnd), p3 }
}
const split = (c: CubicPoints, t: number) => splitCubicAt(c.p0, c.cp1, c.cp2, c.p3, t)

/** The difference of two cubics is a cubic whose controls are the differences
 * of their controls. Its convex hull bounds the error over the whole interval,
 * including between samples. A subdivision tightens the bound near extrema. */
function deviation(a: CubicPoints, b: CubicPoints, limit: number, depth = 0): number {
  const endpoints = Math.max(distance(a.p0, b.p0), distance(a.p3, b.p3))
  const error = Math.max(endpoints, distance(a.cp1, b.cp1), distance(a.cp2, b.cp2))
  if (endpoints > limit || error <= limit || depth === 3) return error
  const left = split(a, 0.5),
    right = split(b, 0.5)
  return Math.max(
    deviation(left.left, right.left, limit, depth + 1),
    deviation(left.right, right.right, limit, depth + 1)
  )
}

interface Fit {
  edge: VectorSegment
  error: number
}
function fit(
  vertices: VectorVertex[],
  a: VectorSegment,
  b: VectorSegment,
  limit: number
): Fit | null {
  const start = a.start,
    end = b.end
  if (start === end) return null
  const p = vertices[start],
    mid = vertices[a.end],
    q = vertices[end]
  const whole = minus(q, p),
    first = minus(mid, p)
  const norm = whole.x ** 2 + whole.y ** 2
  if (norm < 1e-14) return null
  const projected = (first.x * whole.x + first.y * whole.y) / norm
  const straightLine = { start, end, tangentStart: zero(), tangentEnd: zero() }
  if (straight(a) && straight(b)) {
    if (projected <= 0 || projected >= 1) return null
    const error = Math.abs(first.x * whole.y - first.y * whole.x) / Math.sqrt(norm)
    return error <= limit ? { edge: straightLine, error } : null
  }
  const left = cubic(vertices, a),
    right = cubic(vertices, b)
  const d1 = distance(left.cp2, mid),
    d2 = distance(mid, right.cp1)
  const l = distance(p, mid),
    r = distance(q, mid)
  let best: Fit | null = null
  function evaluate(candidate: CubicPoints, t: number, isLine = false) {
    if (!(t > 1e-7 && t < 1 - 1e-7)) return
    const pair = split(candidate, t)
    const error = Math.max(deviation(left, pair.left, limit), deviation(right, pair.right, limit))
    if (error <= limit && (!best || error < best.error)) {
      best = {
        error,
        edge: isLine
          ? straightLine
          : {
              start,
              end,
              tangentStart: minus(candidate.cp1, p),
              tangentEnd: minus(candidate.cp2, q)
            }
      }
    }
  }
  if (projected > 0 && projected < 1) evaluate(line(p, q), projected, true)
  // The ratio of the two handles at a subdivision gives its exact parameter.
  // The adjacent chord lengths provide another candidate for asymmetric joins.
  for (const t of [d1 / (d1 + d2), l / (l + r)]) {
    if (!(t > 1e-7 && t < 1 - 1e-7)) continue
    evaluate(
      {
        p0: p,
        cp1: add(p, minus(left.cp1, p), 1 / t),
        cp2: add(q, minus(right.cp2, q), 1 / (1 - t)),
        p3: q
      },
      t
    )
  }
  return best
}

interface Pair {
  index: number
  first: number
  second: number
  before: VectorSegment
  after: VectorSegment
  fit: Fit
}

/** Reduce disjoint degree-two anchors, starting with the smallest safe change.
 * Each merge adds its bound to the larger inherited bound, so a long chain of
 * individually small changes can never silently exceed the slider tolerance. */
export function simplifyVector(
  net: VectorNetwork,
  tolerance: number,
  selected?: ReadonlySet<number>
) {
  const edges: (VectorSegment | null)[] = [...net.segments]
  const incident = net.vertices.map(() => new Set<number>())
  const histories = edges.map(() => 0)
  const parent = edges.map((_, i) => i)
  const removed = new Set<number>()
  const loops = net.regions.flatMap((r) => r.loops)
  const membership = edges.map(() => [] as number[])
  const counts = loops.map((loop, i) => {
    for (const edge of loop) membership[edge].push(i)
    return loop.length
  })
  net.segments.forEach((s, i) => {
    incident[s.start].add(i)
    incident[s.end].add(i)
  })
  const choices = net.vertices
    .map((_, i) => i)
    .filter(
      (i) =>
        (!selected?.size || selected.has(i)) &&
        incident[i].size === 2 &&
        !net.vertices[i].cornerRadius &&
        !net.vertices[i].strokeCap &&
        !net.vertices[i].strokeJoin
    )
  function propose(index: number): Pair | null {
    const [first, second] = incident[index]
    const before = edges[first],
      after = edges[second]
    if (!before || !after) return null
    const left = before.end === index ? before : reverse(before)
    const right = after.start === index ? after : reverse(after)
    if (left.start === index || right.end === index || left.start === right.end) return null
    const uses = membership[first]
    if (
      uses.length !== membership[second].length ||
      uses.some((i, n) => membership[second][n] !== i || counts[i] <= 3)
    )
      return null
    const accumulated = Math.max(histories[first], histories[second])
    const result = fit(net.vertices, left, right, tolerance - accumulated)
    if (!result) return null
    if (before !== left) result.edge = reverse(result.edge)
    result.error += accumulated
    return { index, first, second, before, after, fit: result }
  }
  let error = 0
  let todo = new Set(choices)
  const eligible = new Set(choices)
  while (todo.size) {
    const next = new Set<number>()
    const batch: Pair[] = []
    for (const index of todo) {
      const proposal = propose(index)
      if (proposal) batch.push(proposal)
    }
    batch.sort((a, b) => a.fit.error - b.fit.error)
    for (const { index, first, second, before, after, fit: result } of batch) {
      const uses = membership[first]
      if (edges[first] !== before || edges[second] !== after || uses.some((i) => counts[i] <= 3))
        continue
      for (const i of uses) counts[i]--
      histories[first] = result.error
      error = Math.max(error, result.error)
      edges[first] = result.edge
      edges[second] = null
      parent[second] = first
      removed.add(index)
      incident[index].clear()
      eligible.delete(index)
      for (const v of [result.edge.start, result.edge.end]) {
        incident[v].delete(second)
        incident[v].add(first)
        if (eligible.has(v)) next.add(v)
      }
    }
    todo = next
  }
  if (!removed.size) return { network: net, error: 0, removed: 0 }
  const vertices: VectorVertex[] = []
  const map = net.vertices.map((v, i) => (removed.has(i) ? -1 : vertices.push({ ...v }) - 1))
  const segments: VectorSegment[] = []
  const indices = edges.map((s) =>
    s ? segments.push({ ...s, start: map[s.start], end: map[s.end] }) - 1 : -1
  )
  function compact(loop: number[]) {
    const result: number[] = []
    for (let i of loop) {
      while (parent[i] !== i) i = parent[i]
      if (result.at(-1) !== indices[i]) result.push(indices[i])
    }
    if (result.length > 1 && result[0] === result.at(-1)) result.pop()
    return result
  }
  const regions = net.regions.map((r) => copyVectorRegion(r, r.loops.map(compact)))
  return { network: { vertices, segments, regions }, error, removed: removed.size }
}
