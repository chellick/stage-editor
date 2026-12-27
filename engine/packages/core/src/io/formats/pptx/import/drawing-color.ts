import { converter } from 'culori'

import { parseColor } from '@open-pencil/scene-graph/color'
import type { Color } from '@open-pencil/scene-graph/primitives'

import { attr, children, num, type Parent } from '#core/io/formats/pptx/opc'

const rgb = converter('rgb'),
  hsl = converter('hsl')
const bound = (n: number) => Math.max(0, Math.min(1, n))
function component(current: number, kind: string, v: number) {
  if (kind.endsWith('Mod')) return current * v
  return kind.endsWith('Off') ? current + v : v
}
function applyHsl(result: Color, kind: string, value: number) {
  const base = hsl({ mode: 'rgb', r: result.r, g: result.g, b: result.b })
  if (kind.startsWith('lum')) base.l = bound(component(base.l, kind, value))
  if (kind.startsWith('sat')) base.s = bound(component(base.s, kind, value))
  if (kind.startsWith('hue'))
    base.h = component(base.h ?? 0, kind, kind === 'hueMod' ? value : (value * 100000) / 60000)
  const { r, g, b } = rgb(base)
  result.r = bound(r)
  result.g = bound(g)
  result.b = bound(b)
}

function initial(element: Parent, token: string): Color {
  switch (element?.localName) {
    case 'scrgbClr': {
      const { r, g, b } = rgb({
        mode: 'lrgb',
        r: num(element, 'r') / 100000,
        g: num(element, 'g') / 100000,
        b: num(element, 'b') / 100000
      })
      return { r: bound(r), g: bound(g), b: bound(b), a: 1 }
    }
    case 'hslClr': {
      const { r, g, b } = rgb({
        mode: 'hsl',
        h: num(element, 'hue') / 60000,
        s: bound(num(element, 'sat') / 100000),
        l: bound(num(element, 'lum') / 100000)
      })
      return { r, g, b, a: 1 }
    }
    case 'prstClr': {
      const name = attr(element, 'val')
        .replace(/^dk/, 'dark')
        .replace(/^lt/, 'light')
        .replace(/^med(?=[A-Z])/, 'medium')
      if (/^[a-zA-Z]{3,30}$/.test(name)) return parseColor(name.toLowerCase())
      break
    }
  }
  return parseColor(/^[A-Fa-f0-9]{6}$/.test(token) ? '#' + token : '#000000')
}

/** DrawingML applies each operation in document order. Luminance shifts are
 * changes to HSL lightness. This keeps the hue of saturated brand colours. */
export function drawingColor(source: Parent, token: string) {
  const result = initial(source, token)
  for (const transform of children(source)) {
    const kind = transform.localName ?? ''
    const ratio = num(transform, 'val') / 100000
    if (/^(hue|sat|lum)(Mod|Off)?$/.test(kind)) {
      applyHsl(result, kind, ratio)
      continue
    }
    if (/^alpha(Mod|Off)?$/.test(kind)) {
      result.a = bound(component(result.a, kind, ratio))
      continue
    }
    for (const [name, channel] of [
      ['red', 'r'],
      ['green', 'g'],
      ['blue', 'b']
    ] as const) {
      const c = result[channel]
      if (kind === 'tint') result[channel] = bound(1 - (1 - c) * ratio)
      else if (kind === 'shade') result[channel] = bound(c * ratio)
      else if (kind === 'inv') result[channel] = 1 - c
      else if (kind.startsWith(name)) result[channel] = bound(component(c, kind, ratio))
    }
  }
  return result
}
