import type { VectorNetwork } from '@open-pencil/scene-graph'
import type { Vector } from '@open-pencil/scene-graph/primitives'

import {
  attr,
  child,
  children,
  num,
  path,
  type Element,
  type Parent
} from '#core/io/formats/pptx/opc'

import { arcTo } from './arcs'
import { properties, type Scope } from './context'
import { presetOutline } from './presets'

export function transform(sources: Element[]) {
  return sources
    .map((shape) => child(properties(shape), 'xfrm') ?? child(shape, 'xfrm'))
    .find(Boolean)
}

export function box(scope: Scope, xfrm: Parent) {
  const offset = child(xfrm, 'off')
  const size = child(xfrm, 'ext')
  return {
    x: (num(offset, 'x') - scope.left) * scope.sx,
    y: (num(offset, 'y') - scope.top) * scope.sy,
    width: Math.max(0, num(size, 'cx') * scope.sx),
    height: Math.max(0, num(size, 'cy') * scope.sy),
    rotation: num(xfrm, 'rot') / 60000,
    flipX: ['true', '1'].includes(attr(xfrm, 'flipH')),
    flipY: ['true', '1'].includes(attr(xfrm, 'flipV'))
  }
}

export function groupScope(
  scope: Scope,
  bounds: ReturnType<typeof box>,
  xfrm: Parent,
  parentId: string
): Scope {
  const extent = child(xfrm, 'chExt')
  const origin = child(xfrm, 'chOff')
  return {
    ...scope,
    parentId,
    left: num(origin, 'x'),
    top: num(origin, 'y'),
    sx: num(extent, 'cx') > 0 ? bounds.width / num(extent, 'cx') : scope.sx,
    sy: num(extent, 'cy') > 0 ? bounds.height / num(extent, 'cy') : scope.sy
  }
}

/** Preserve editable freeform outlines, including cubic and quadratic Bézier segments. */
export function outline(
  props: Parent,
  preset: string,
  width: number,
  height: number
): VectorNetwork | undefined {
  const network: VectorNetwork = { vertices: [], segments: [], regions: [] }
  const { vertices, segments, regions } = network
  let loops: number[][] = []
  let loop: number[] = []
  let first = -1
  function move(point: Vector) {
    loop = []
    first = vertices.length
    vertices.push(point)
  }
  function line(point: Vector, a?: Vector, b?: Vector, close = false) {
    if (first < 0) return
    const start = vertices.length - 1
    const end = close ? first : vertices.length
    if (!close) vertices.push(point)
    const from = vertices[start]
    const fraction = a && !b ? 2 / 3 : 1
    const to = b ?? a
    const tangentStart = a
      ? { x: (a.x - from.x) * fraction, y: (a.y - from.y) * fraction }
      : { x: 0, y: 0 }
    const tangentEnd = to
      ? { x: (to.x - point.x) * fraction, y: (to.y - point.y) * fraction }
      : { x: 0, y: 0 }
    loop.push(segments.length)
    segments.push({ start, end, tangentStart, tangentEnd })
  }
  function close() {
    if (first < 0 || !loop.length) return
    const a = vertices[first],
      b = vertices[vertices.length - 1]
    if (a.x === b.x && a.y === b.y && loop.length > 1) {
      segments[loop[loop.length - 1]].end = first
      vertices.pop()
    } else line(a, undefined, undefined, true)
    loops.push(loop)
    first = -1
  }
  for (const pathNode of children(path(props, 'custGeom', 'pathLst'), 'path')) {
    loops = []
    first = -1
    const sx = width / Math.max(1, num(pathNode, 'w', width))
    const sy = height / Math.max(1, num(pathNode, 'h', height))
    for (const command of children(pathNode)) {
      const points = children(command, 'pt').map((pt) => ({
        x: num(pt, 'x') * sx,
        y: num(pt, 'y') * sy
      }))
      if (command.localName === 'close') close()
      if (command.localName === 'arcTo' && first >= 0)
        arcTo(command, vertices[vertices.length - 1], sx, sy, line)
      if (!points.length) continue
      if (command.localName === 'moveTo') move(points[0])
      else if (command.localName === 'lnTo') line(points[0])
      else if (command.localName === 'cubicBezTo' && points.length === 3)
        line(points[2], points[0], points[1])
      else if (command.localName === 'quadBezTo' && points.length === 2) line(points[1], points[0])
    }
    if (loops.length && attr(pathNode, 'fill') !== 'none')
      regions.push({ windingRule: 'NONZERO', loops })
  }
  return segments.length ? network : presetOutline(props, preset, width, height)
}
