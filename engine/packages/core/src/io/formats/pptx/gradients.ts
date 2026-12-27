import type { Fill, GradientStop, SceneNode, Stroke } from '@open-pencil/scene-graph'
import { gradientPoint, applyGradientTransform } from '@open-pencil/scene-graph/gradient'
import { isDrawnPaint } from '@open-pencil/scene-graph/paints'
import { styleRunPieces } from '@open-pencil/scene-graph/text'

import type { SkiaRenderer } from '#core/canvas'

import { textFallback, textLocation } from './gradient-text'
import { add, all, child, children, path, type Element, type Parent } from './opc'
import { clamp01, firstVisibleFill, firstVisibleStroke, hex } from './style'

type Paint = Fill | Stroke
export function nativeGradient(fill: Paint) {
  return (
    (fill.type === 'GRADIENT_LINEAR' || fill.type === 'GRADIENT_RADIAL') &&
    !!fill.gradientTransform &&
    (fill.gradientStops?.length ?? 0) > 1
  )
}
function colorAt(stops: GradientStop[], t: number) {
  const upper = stops.findIndex((stop) => stop.position >= t)
  if (upper === -1) return stops[stops.length - 1].color
  if (!upper) return stops[0].color
  const a = stops[upper - 1],
    b = stops[upper]
  const ratio = (t - a.position) / Math.max(1e-10, b.position - a.position)
  const mix = (x: number, y: number) => x + (y - x) * ratio
  return {
    r: mix(a.color.r, b.color.r),
    g: mix(a.color.g, b.color.g),
    b: mix(a.color.b, b.color.b),
    a: mix(a.color.a, b.color.a)
  }
}
function percent(fraction: number) {
  return Math.round(fraction * 100000)
}

/** Figma's first affine row gives the ramp coordinate at each corner.
 * PowerPoint covers the entire projected box. Move stops onto that interval
 * and synthesize the edge colors when either handle lies outside the box. */
function projected(stops: GradientStop[], min: number, span: number): GradientStop[] {
  if (span < 1e-9) return [0, 1].map((position) => ({ position, color: colorAt(stops, min) }))
  const mapped = stops
    .filter((stop) => stop.position >= min && stop.position <= min + span)
    .map((stop) => ({ position: (stop.position - min) / span, color: stop.color }))
  if (!mapped.length || mapped[0].position > 0)
    mapped.unshift({ position: 0, color: colorAt(stops, min) })
  if (mapped[mapped.length - 1].position < 1)
    mapped.push({ position: 1, color: colorAt(stops, min + span) })
  return mapped
}

function writeStops(parent: Element, stops: GradientStop[], opacity: number) {
  const list = add(parent, 'a:gsLst')
  for (const { color, position } of stops) {
    const item = add(list, 'a:gs', { pos: percent(clamp01(position)) })
    const swatch = add(item, 'a:srgbClr', { val: hex(color) })
    const val = percent(clamp01(opacity * color.a))
    if (val !== 100000) add(swatch, 'a:alpha', { val })
  }
}
function drawGradient(parent: Element, node: SceneNode, paint: Paint, opacity: number) {
  const matrix = paint.gradientTransform
  if (!matrix || !paint.gradientStops) return
  const stops = paint.gradientStops.toSorted((a, b) => a.position - b.position)
  const gradient = add(parent, 'a:gradFill', { rotWithShape: 1 })
  const alpha = opacity * paint.opacity
  if (paint.type === 'GRADIENT_LINEAR') {
    const { m00: x, m01: y, m02: origin } = matrix
    const span = Math.abs(x) + Math.abs(y)
    const start = origin + Math.min(0, x) + Math.min(0, y)
    const radians = Math.atan2(y / Math.max(1, node.height), x / Math.max(1, node.width))
    const ang = Math.round((radians * 10800000) / Math.PI)
    writeStops(gradient, projected(stops, start, span), alpha)
    add(gradient, 'a:lin', { ang: (ang + 21600000) % 21600000, scaled: 0 })
  } else {
    const center = gradientPoint(matrix, { x: 0.5, y: 0.5 })
    const x = percent(clamp01(center.x)),
      y = percent(clamp01(center.y))
    // DrawingML reaches 100% in the far corner. Figma reaches it at the
    // radius handle, often halfway along an edge.
    let span = 0
    for (const x of [0, 1])
      for (const y of [0, 1]) {
        const corner = applyGradientTransform(matrix, { x, y })
        span = Math.max(span, 2 * Math.hypot(corner.x - 0.5, corner.y - 0.5))
      }
    writeStops(gradient, projected(stops, 0, span), alpha)
    const radial = add(gradient, 'a:path', { path: 'circle' })
    add(radial, 'a:fillToRect', { l: x, t: y, r: 100000 - x, b: 100000 - y })
  }
}
function replace(parent: Parent, node: SceneNode, paint: Paint | null, opacity: number) {
  if (!parent || !paint || !nativeGradient(paint)) return
  const siblings = children(parent)
  const index = siblings.findIndex((el) => ['noFill', 'solidFill'].includes(el.localName ?? ''))
  if (index === -1) return
  parent.removeChild(siblings[index])
  drawGradient(parent, node, paint, opacity)
  for (const sibling of siblings.slice(index + 1)) parent.appendChild(sibling)
}
function textPaint(shape: Element, node: SceneNode, opacity: number, renderer?: SkiaRenderer) {
  const locate = textLocation(node, renderer)
  const base = firstVisibleFill(node)
  const runs = all(child(shape, 'txBody'), 'r')
  let index = 0
  for (const part of styleRunPieces(node.styleRuns, node.text.length)) {
    const custom = part.style?.fills
    const fill = custom ? (custom.find(isDrawnPaint) ?? null) : base
    let offset = part.start
    for (const line of node.text.slice(part.start, part.end).split(/\r?\n/)) {
      if (!line) continue
      const begin = node.text.indexOf(line, offset)
      offset = begin + line.length
      const run = runs[index++]
      const style = child(run, 'rPr')
      if (fill?.type === 'SOLID' || !fill) {
        const color = path(style, 'solidFill', 'srgbClr')
        const val = fill ? percent(clamp01(opacity * fill.opacity * fill.color.a)) : 0
        if (color && val !== 100000)
          (child(color, 'alpha') ?? add(color, 'a:alpha')).setAttribute('val', String(val))
      } else if (run && nativeGradient(fill) && fill.gradientStops) {
        replace(style, node, fill, opacity)
        const stops = fill.gradientStops.toSorted((a, b) => a.position - b.position)
        textFallback(run, fill, opacity, (t) => colorAt(stops, t), begin, locate)
      }
    }
  }
}
export function nativePaint(
  shape: Element,
  node: SceneNode,
  opacity: number,
  renderer?: SkiaRenderer
) {
  if (shape.localName !== 'sp') return
  if (node.type === 'TEXT') {
    textPaint(shape, node, opacity, renderer)
    return
  }
  const props = child(shape, 'spPr')
  const fill = firstVisibleFill(node)
  const stroke = firstVisibleStroke(node)
  if (node.type !== 'LINE') replace(props, node, fill, opacity)
  replace(child(props, 'ln'), node, stroke ?? (node.type === 'LINE' ? fill : null), opacity)
}

export function paintBackground(root: Element, node: SceneNode) {
  replace(path(root, 'cSld', 'bg', 'bgPr'), node, firstVisibleFill(node), node.opacity)
}
