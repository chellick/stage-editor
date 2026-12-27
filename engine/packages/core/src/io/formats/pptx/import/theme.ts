import type { Effect, Fill, Stroke } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import {
  ellipticalGradientTransform,
  linearGradientTransform
} from '@open-pencil/scene-graph/gradient'
import type { Size } from '@open-pencil/scene-graph/primitives'

import {
  attr,
  child,
  children,
  find,
  num,
  path,
  yes,
  type Element,
  type Parent,
  type Part
} from '#core/io/formats/pptx/opc'

import { properties, type SlideContext } from './context'
import { drawingColor } from './drawing-color'

const DEFAULT_COLORS = {
  lt1: 'FFFFFF',
  dk1: '000000',
  lt2: 'E7E6E6',
  dk2: '44546A',
  accent1: '4472C4',
  accent2: 'ED7D31',
  accent3: 'A5A5A5',
  accent4: 'FFC000',
  accent5: '5B9BD5',
  accent6: '70AD47',
  hlink: '0563C1',
  folHlink: '954F72'
}

export function themeColors(theme: Part | undefined, ...parts: Array<Part | undefined>) {
  const palette = new Map(Object.entries(DEFAULT_COLORS))
  for (const entry of children(find(theme?.root, 'clrScheme'))) {
    const value = attr(child(entry, 'srgbClr'), 'val') || attr(child(entry, 'sysClr'), 'lastClr')
    if (entry.localName && /^[a-f0-9]{6}$/i.test(value)) palette.set(entry.localName, value)
  }
  const colorMap = new Map(Object.entries({ bg1: 'lt1', bg2: 'lt2', tx1: 'dk1', tx2: 'dk2' }))
  for (const part of parts) {
    const mapping =
      child(part?.root, 'clrMap') ?? path(part?.root, 'clrMapOvr', 'overrideClrMapping')
    if (mapping)
      for (const key of [...colorMap.keys(), ...palette.keys()]) {
        const value = attr(mapping, key)
        if (value) colorMap.set(key, value)
      }
  }
  return { palette, colorMap }
}

function bound(value: number) {
  return Math.max(0, Math.min(1, value))
}

export function color(ctx: SlideContext, element: Parent, fallback = 'tx1') {
  const source = children(element).find((node) => node.localName?.endsWith('Clr'))
  const name = attr(source, 'val') || fallback
  const key = name === 'phClr' ? fallback : name
  let value = ctx.palette.get(ctx.colorMap.get(key) ?? key) ?? key
  if (source?.localName === 'sysClr') value = attr(source, 'lastClr', '000000')
  return drawingColor(source, value)
}

export function solid(ctx: SlideContext, element: Parent, fallback = 'tx1') {
  return colorToFill(color(ctx, element, fallback))
}

function gradientAxis(gradient: Element, size?: Size) {
  const line = child(gradient, 'lin')
  const angle = (num(line, 'ang') * Math.PI) / 10800000
  // DrawingML unscaled angles use canvas space. Our gradient handles are UVs.
  const unscaled = size && !yes(line, 'scaled', true)
  const dx = Math.cos(angle) * (unscaled ? Math.max(size.width, 1) : 1)
  const dy = Math.sin(angle) * (unscaled ? Math.max(size.height, 1) : 1)
  const length = Math.hypot(dx, dy)
  return { x: dx / length, y: dy / length }
}
export function paints(ctx: SlideContext, element: Parent, size?: Size): Fill[] | undefined {
  if (child(element, 'noFill')) return []
  const fill = child(element, 'solidFill')
  if (fill) return [solid(ctx, fill)]
  const gradient = child(element, 'gradFill')
  if (gradient) {
    const stops = children(child(gradient, 'gsLst'), 'gs')
      .map((stop) => ({
        position: bound(num(stop, 'pos') / 100000),
        color: color(ctx, stop)
      }))
      .sort((a, b) => a.position - b.position)
    if (stops.length) {
      const radial = !!child(gradient, 'path')
      const { x, y } = gradientAxis(gradient, size)
      const rect = path(gradient, 'path', 'fillToRect')
      const cx = rect ? (100000 + num(rect, 'l') - num(rect, 'r')) / 200000 : 0.5
      const cy = rect ? (100000 + num(rect, 't') - num(rect, 'b')) / 200000 : 0.5
      const extent = Math.hypot(Math.max(cx, 1 - cx), Math.max(cy, 1 - cy))
      const radius = (Math.abs(x) + Math.abs(y)) / 2
      const start = radial ? { x: 0.5, y: 0.5 } : { x: 0.5 - x * radius, y: 0.5 - y * radius }
      const end = { x: 0.5 + x * radius, y: 0.5 + y * radius }
      return [
        {
          ...colorToFill('#ffffff'),
          type: radial ? 'GRADIENT_RADIAL' : 'GRADIENT_LINEAR',
          gradientStops: stops,
          gradientTransform: radial
            ? ellipticalGradientTransform(
                { x: cx, y: cy },
                { x: cx + extent, y: cy },
                { x: cx, y: cy + extent }
              )
            : linearGradientTransform(start, end)
        }
      ]
    }
  }
  const reference = child(child(element, 'pattFill'), 'fgClr')
  if (reference) return [solid(ctx, reference)]
}

function inheritedShadow(ctx: SlideContext, style: Parent) {
  const n = num(child(style, 'effectRef'), 'idx')
  if (!Number.isInteger(n) || n < 1) return
  const list = path(ctx.theme?.root, 'themeElements', 'fmtScheme', 'effectStyleLst')
  return path(children(list, 'effectStyle')[n - 1], 'effectLst', 'outerShdw')
}

export function shapeStyle(ctx: SlideContext, sources: Element[], size?: Size) {
  let fills: Fill[] | undefined
  let strokes: Stroke[] | undefined
  let effects: Effect[] | undefined
  for (const shape of sources) {
    const props = properties(shape)
    const style = child(shape, 'style')
    const fillRef = child(style, 'fillRef')
    fills ??=
      paints(ctx, props, size) ??
      (num(fillRef, 'idx') > 0 ? [solid(ctx, fillRef, 'accent1')] : undefined)
    const line = child(props, 'ln')
    const lineRef = child(style, 'lnRef')
    const lineFill =
      paints(ctx, line, size) ??
      (num(lineRef, 'idx') > 0 ? [solid(ctx, lineRef, 'accent1')] : undefined)
    if (!strokes && lineFill) {
      const weight = Math.max(0, num(line, 'w', 12700) * ctx.scale)
      const dash = attr(child(line, 'prstDash'), 'val')
      strokes = lineFill.map((fill) => ({
        ...fill,
        weight,
        align: 'CENTER',
        ...(dash && dash !== 'solid'
          ? { dashPattern: dash.includes('ot') ? [weight, 2 * weight] : [3 * weight, 2 * weight] }
          : {})
      }))
    }
    const effectsList = child(props, 'effectLst')
    const shadow = effectsList ? child(effectsList, 'outerShdw') : inheritedShadow(ctx, style)
    if (effectsList && !shadow) effects ??= []
    if (!effects && shadow) {
      const direction = (num(shadow, 'dir') * Math.PI) / 10800000
      const distance = num(shadow, 'dist') * ctx.scale
      effects = [
        {
          type: 'DROP_SHADOW',
          visible: true,
          color: color(ctx, shadow),
          spread: 0,
          radius: Math.max(0, num(shadow, 'blurRad') * ctx.scale),
          offset: { x: distance * Math.cos(direction), y: distance * Math.sin(direction) }
        }
      ]
    }
  }
  return { fills: fills ?? [], strokes: strokes ?? [], effects: effects ?? [] }
}
