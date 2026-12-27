import type { SceneGraph, SceneNode, VectorNetwork } from '@open-pencil/scene-graph'
import { isDrawnPaint } from '@open-pencil/scene-graph/paints'
import {
  addOpenSegmentsToPath,
  addRegionToPath,
  arcOutline,
  replayOutline,
  type PathSink
} from '@open-pencil/scene-graph/paths'
import { polygonOutline } from '@open-pencil/scene-graph/polygon'
import type { Vector } from '@open-pencil/scene-graph/primitives'

import { add, child, children, type Element } from './opc'

interface Edge {
  end: Vector
  cp1?: Vector
  cp2?: Vector
}
export interface Contour {
  start: Vector
  edges: Edge[]
  closed: boolean
}

const finite = (v: Vector) => Number.isFinite(v.x) && Number.isFinite(v.y)

/** Limit large or region-painted networks to the existing isolated bitmap export.
 * A simple shape maps to a single native DrawingML path with independently editable points. */
export function editableVector(node: SceneNode) {
  if (node.type !== 'VECTOR' || node.childIds.length || !node.width || !node.height) return false
  const network = node.vectorNetwork
  if (!network?.segments.length || network.segments.length > 32768 || network.regions.length > 64)
    return false
  if (network.vertices.some((v) => !finite(v))) return false
  if (
    network.segments.some(
      (s) =>
        !network.vertices[s.start] ||
        !network.vertices[s.end] ||
        !finite(s.tangentStart) ||
        !finite(s.tangentEnd)
    )
  )
    return false
  if (node.fills.some((f) => isDrawnPaint(f) && (f.type === 'IMAGE' || f.type === 'VIDEO')))
    return false
  let total = 0
  for (const region of network.regions) {
    if (
      region.fills ||
      region.fillStyleId ||
      region.loops.length > (region.windingRule === 'EVENODD' ? 24 : 8192)
    )
      return false
    for (const loop of region.loops) {
      total += loop.length
      if (total > 32768 || loop.some((i) => !network.segments[i])) return false
    }
  }
  return true
}

export function trace(emit: (sink: PathSink) => void) {
  const paths: Contour[] = []
  let current: Contour | undefined
  emit({
    moveTo(x, y) {
      current = { start: { x, y }, edges: [], closed: false }
      paths.push(current)
    },
    lineTo(x, y) {
      current?.edges.push({ end: { x, y } })
    },
    cubicTo(x1, y1, x2, y2, x, y) {
      current?.edges.push({ end: { x, y }, cp1: { x: x1, y: y1 }, cp2: { x: x2, y: y2 } })
    },
    close() {
      if (current) current.closed = true
    }
  })
  return paths.filter((path) => path.edges.length)
}

function polygon(contour: Contour) {
  const points = [contour.start]
  for (const { end, cp1, cp2 } of contour.edges) {
    const from = points[points.length - 1]
    if (cp1 && cp2)
      for (let i = 1; i < 6; i++) {
        const t = i / 6,
          r = 1 - t
        const axis = (k: 'x' | 'y') =>
          from[k] * r ** 3 + 3 * cp1[k] * r ** 2 * t + 3 * cp2[k] * r * t ** 2 + end[k] * t ** 3
        points.push({ x: axis('x'), y: axis('y') })
      }
    points.push(end)
  }
  return points
}

function contains(loop: Vector[], point: Vector) {
  let inside = false
  let prior = loop[loop.length - 1]
  for (const current of loop) {
    if (current.y > point.y !== prior.y > point.y) {
      const cut =
        current.x + ((prior.x - current.x) * (point.y - current.y)) / (prior.y - current.y)
      if (cut > point.x) inside = !inside
    }
    prior = current
  }
  return inside
}
function clockwise(loop: Vector[]) {
  let area = 0
  let prior = loop[loop.length - 1]
  for (const point of loop) {
    area += prior.x * point.y - point.x * prior.y
    prior = point
  }
  return area >= 0
}

function reverse(contour: Contour) {
  const { edges, start } = contour
  const next = edges.map((e, i) => ({ end: i ? edges[i - 1].end : start, cp1: e.cp2, cp2: e.cp1 }))
  contour.start = edges[edges.length - 1].end
  contour.edges = next.reverse()
}

/** PowerPoint uses non-zero winding for freeforms. Reverse nested even-odd rings so that
 * holes remain transparent in PowerPoint, Impress and the exported deck's own preview. */
function orient(contours: Contour[]) {
  if (contours.length < 2 || contours.length > 24) return
  const shapes = contours.map(polygon)
  for (const [i, loop] of contours.entries()) {
    let depth = 0
    for (const [j, shape] of shapes.entries()) if (i !== j && contains(shape, loop.start)) depth++
    if (clockwise(shapes[i]) !== (depth % 2 === 0)) reverse(loop)
  }
}

function regions(network: VectorNetwork, corner: number) {
  const { vertices, segments } = network
  const covered = new Set<number>()
  const shapes = network.regions.map((region) => {
    for (const loop of region.loops) for (const index of loop) covered.add(index)
    const paths = trace((sink) => addRegionToPath(sink, region, segments, vertices))
    if (region.windingRule === 'EVENODD') orient(paths)
    return { paths, fill: true }
  })
  const open = segments.filter((_, i) => !covered.has(i))
  if (open.length) {
    const paths = trace((sink) => addOpenSegmentsToPath(sink, open, vertices, corner))
    shapes.push({ paths, fill: !shapes.length })
  }
  return shapes
}

function arcs(node: SceneNode, sink: PathSink) {
  const { cx, cy, contours } = arcOutline(node)
  for (const contour of contours) {
    let first = true
    for (const segment of contour) {
      if (segment.type === 'centre') {
        sink.lineTo(cx, cy)
        continue
      }
      const { start, sweep, rx, ry } = segment
      const at = (a: number) => ({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) })
      const origin = at(start)
      if (first) sink.moveTo(origin.x, origin.y)
      else sink.lineTo(origin.x, origin.y)
      first = false
      const count = Math.max(1, Math.min(4, Math.ceil((Math.abs(sweep) * 2) / Math.PI)))
      const span = sweep / count,
        handle = (4 * Math.tan(span / 4)) / 3
      for (let i = 0; i < count; i++) {
        const a = start + i * span,
          b = a + span
        const p = at(a),
          q = at(b)
        sink.cubicTo(
          p.x - handle * rx * Math.sin(a),
          p.y + handle * ry * Math.cos(a),
          q.x + handle * rx * Math.sin(b),
          q.y - handle * ry * Math.cos(b),
          q.x,
          q.y
        )
      }
    }
    sink.close()
  }
}

function outlines(node: SceneNode) {
  if (node.type === 'STAR' || node.type === 'POLYGON')
    return [{ paths: trace((sink) => replayOutline(polygonOutline(node), sink)), fill: true }]
  if (node.type === 'ELLIPSE' && node.arcData)
    return [{ paths: trace((sink) => arcs(node, sink)), fill: true }]
  if (node.type === 'VECTOR' && node.vectorNetwork)
    return regions(node.vectorNetwork, node.cornerRadius)
  return []
}

export function vectorShape(shape: Element, node: SceneNode, clipped?: Contour[]) {
  const props = child(shape, 'spPr')
  const original = child(props, 'prstGeom')
  if (!props || !original) return
  const shapes = clipped ? [{ paths: clipped, fill: true }] : outlines(node)
  if (!shapes.length) return
  const siblings = children(props)
  const following = siblings.slice(siblings.indexOf(original) + 1)
  props.removeChild(original)
  const geom = add(props, 'a:custGeom')
  add(geom, 'a:avLst')
  add(geom, 'a:gdLst')
  add(geom, 'a:ahLst')
  add(geom, 'a:cxnLst')
  add(geom, 'a:rect', { l: 'l', t: 't', r: 'r', b: 'b' })
  const list = add(geom, 'a:pathLst')
  const unit = Math.min(10000, 1e8 / Math.max(1, node.width, node.height))
  const coord = (n: number) => Math.round(n * unit)
  const point = (item: Element, v: Vector) => add(item, 'a:pt', { x: coord(v.x), y: coord(v.y) })
  for (const { paths, fill } of shapes) {
    if (!paths.length) continue
    const path = add(list, 'a:path', {
      w: Math.max(1, coord(node.width)),
      h: Math.max(1, coord(node.height)),
      fill: fill ? 'norm' : 'none'
    })
    for (const contour of paths) {
      point(add(path, 'a:moveTo'), contour.start)
      for (const { cp1, cp2, end } of contour.edges) {
        if (cp1 && cp2) {
          const command = add(path, 'a:cubicBezTo')
          point(command, cp1)
          point(command, cp2)
          point(command, end)
        } else point(add(path, 'a:lnTo'), end)
      }
      if (contour.closed) add(path, 'a:close')
    }
  }
  for (const item of following) props.appendChild(item)
}

export function isVectorOnlyContainer(graph: SceneGraph, node: SceneNode): boolean {
  const children = node.childIds
    .map((id) => graph.getNode(id))
    .filter((child): child is SceneNode => child?.visible === true)
  return (
    children.length > 0 &&
    children.every((child) => child.type === 'VECTOR') &&
    !children.every(editableVector)
  )
}
