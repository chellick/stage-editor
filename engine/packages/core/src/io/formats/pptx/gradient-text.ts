import type { Fill, SceneNode } from '@open-pencil/scene-graph'
import { applyGradientTransform } from '@open-pencil/scene-graph/gradient'
import type { Color, Vector } from '@open-pencil/scene-graph/primitives'

import type { SkiaRenderer } from '#core/canvas'
import { rangeRects } from '#core/canvas/text-matches/stage'
import { estimateTextSize } from '#core/layout/text/measurement'

import { add, child, children, type Element } from './opc'
import { hex, clamp01 } from './style'

/** A short title in a wide text box only reaches part of the gradient. Use the
 * actual laid-out glyph positions in the desktop app. A headless exporter may
 * have no live font renderer, so estimate per line while preserving alignment. */
export function textLocation(node: SceneNode, renderer?: SkiaRenderer) {
  const w = Math.max(1, node.width),
    h = Math.max(1, node.height)
  let fallback: ReturnType<typeof linePositions> | undefined
  return (start: number, end: number): Vector => {
    if (renderer?.fontsLoaded && node.textPathData === null) {
      const hit = rangeRects(renderer, node, { start, end })[0]
      if (hit) return { x: (hit.x + hit.width / 2) / w, y: (hit.y + hit.height / 2) / h }
    }
    fallback ??= linePositions(node, w, h)
    return fallback((start + end) / 2)
  }
}
function linePositions(node: SceneNode, w: number, h: number) {
  const rows = node.text.split('\n')
  const height = Math.min(1, estimateTextSize(node).height / h)
  const vert = node.textAlignVertical
  const padding = vert === 'CENTER' ? 0.5 : Number(vert === 'BOTTOM')
  const align = node.textAlignHorizontal
  const left = align === 'CENTER' ? 0.5 : Number(align === 'RIGHT')
  let offset = 0
  const lines = rows.map((row, index) => {
    const width = Math.min(1, estimateTextSize({ ...node, text: row }).width / w)
    const start = offset
    offset += row.length + 1
    const y = (1 - height) * padding + (height * (index + 0.5)) / rows.length
    return { start, end: offset, width, y, length: Math.max(1, row.length) }
  })
  return (position: number) => {
    const line = lines.find((item) => position < item.end) ?? lines[lines.length - 1]
    const x = (1 - line.width) * left + (line.width * (position - line.start)) / line.length
    return { x, y: line.y }
  }
}

/** Older viewers flatten text gradients to one color. Keep the primary gradient
 * intact for PowerPoint and provide editable, grapheme-aligned fallback runs. */
const fallbackSteps = 48
export function textFallback(
  run: Element,
  fill: Fill,
  opacity: number,
  sample: (position: number) => Color,
  offset: number,
  location: ReturnType<typeof textLocation>
) {
  const parent = run.parentNode as Element | null
  const text = child(run, 't')?.textContent
  const transform = fill.gradientTransform
  if (!parent || !('localName' in parent) || !text || !transform || text.length > 4096) return
  const siblings = children(parent)
  const index = siblings.indexOf(run)
  if (index === -1) return
  const wrapper = add(parent, 'mc:AlternateContent')
  const native = add(wrapper, 'mc:Choice', { Requires: 'p159' })
  native.setAttributeNS(
    'http://www.w3.org/2000/xmlns/',
    'xmlns:p159',
    'http://schemas.microsoft.com/office/powerpoint/2015/09/main'
  )
  native.appendChild(run)
  const fallback = add(wrapper, 'mc:Fallback')
  const graphemes = Array.from(
    new Intl.Segmenter('und', { granularity: 'grapheme' }).segment(text),
    (part) => part.segment
  )
  const step = Math.ceil(graphemes.length / fallbackSteps)
  for (let i = 0; i < graphemes.length; i += step) {
    const slice = graphemes.slice(i, i + step)
    const segment = slice.join('')
    const point = applyGradientTransform(transform, location(offset, offset + segment.length))
    offset += segment.length
    const t =
      fill.type === 'GRADIENT_RADIAL' ? 2 * Math.hypot(point.x - 0.5, point.y - 0.5) : point.x
    const value = sample(t)
    const copy = run.cloneNode(true) as Element
    const props = child(copy, 'rPr')
    const content = child(copy, 't')
    const gradient = child(props, 'gradFill')
    if (!props || !content || !gradient) continue
    content.textContent = segment
    const after = children(props).slice(children(props).indexOf(gradient) + 1)
    props.removeChild(gradient)
    const color = add(add(props, 'a:solidFill'), 'a:srgbClr', { val: hex(value) })
    const val = Math.round(100000 * clamp01(opacity * value.a * fill.opacity))
    if (val !== 100000) add(color, 'a:alpha', { val })
    for (const node of after) props.appendChild(node)
    fallback.appendChild(copy)
  }
  for (const item of siblings.slice(index + 1)) parent.appendChild(item)
}
