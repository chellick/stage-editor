import { isEqual } from 'es-toolkit'

import type {
  CharacterStyleOverride,
  SceneNode,
  StyleRun,
  TextLength,
  TextParagraphStyle
} from '@open-pencil/scene-graph'
import type { Size } from '@open-pencil/scene-graph/primitives'

import { hyperlink } from '#core/io/formats/pptx/links'
import {
  attr,
  child,
  children,
  find,
  num,
  path,
  type Element,
  type Parent
} from '#core/io/formats/pptx/opc'

import { inheritedAttr, inheritedNumber, placeholder, type SlideContext } from './context'
import { alignment, appendParagraph, lineBreak } from './paragraph'
import { paints, solid } from './theme'

function masterStyle(ctx: SlideContext, sources: Element[]) {
  const role = sources.map((shape) => attr(placeholder(shape), 'type')).find(Boolean)
  const title = role === 'title' || role === 'ctrTitle'
  const body = role === 'body' || role === 'obj' || role === 'subTitle'
  const regular = body ? 'bodyStyle' : 'otherStyle'
  const style = title ? 'titleStyle' : regular
  return { title, style: path(ctx.master?.root, 'txStyles', style) }
}

function font(ctx: SlideContext, styles: Array<Element | undefined>, title: boolean) {
  const face = inheritedAttr(
    styles.map((style) => child(style, 'latin')),
    'typeface',
    title ? '+mj-lt' : '+mn-lt'
  )
  if (face && !face.startsWith('+')) return face
  const family = face.startsWith('+mj') ? 'majorFont' : 'minorFont'
  return attr(path(find(ctx.theme?.root, 'fontScheme'), family, 'latin'), 'typeface') || 'Arial'
}

function isOn(value: string) {
  return ['1', 'on', 'true'].includes(value)
}

function spacing(ctx: SlideContext, element: Parent): TextLength | null {
  const pt = child(element, 'spcPts')
  if (pt) return { unit: 'PIXELS', value: num(pt, 'val') * 127 * ctx.scale }
  const pct = child(element, 'spcPct')
  if (pct) return { unit: 'PERCENT', value: num(pct, 'val') / 1000 }
  return null
}

function runStyle(
  ctx: SlideContext,
  run: Element,
  props: Array<Element | undefined>,
  title: boolean,
  fontRef: Parent,
  size?: Size
) {
  const styles = [child(run, 'rPr'), ...props.map((item) => child(item, 'defRPr'))]
  const foreground = styles.map((style) => paints(ctx, style, size)).find(Boolean)
  const link = hyperlink(ctx, styles.map((style) => child(style, 'hlinkClick')).find(Boolean))
  const strike = inheritedAttr(styles, 'strike', 'noStrike') !== 'noStrike'
  const underline = inheritedAttr(styles, 'u', 'none') !== 'none'
  const decoration = underline ? 'UNDERLINE' : 'NONE'
  const style: CharacterStyleOverride = {
    fontFamily: font(ctx, styles, title),
    fontWeight: isOn(inheritedAttr(styles, 'b')) ? 700 : 400,
    italic: isOn(inheritedAttr(styles, 'i')),
    fontSize: Math.max(1, inheritedNumber(styles, 'sz', title ? 3200 : 1800) * 127 * ctx.scale),
    textDecoration: strike ? 'STRIKETHROUGH' : decoration,
    letterSpacing: { unit: 'PIXELS', value: inheritedNumber(styles, 'spc') * 127 * ctx.scale },
    fills: foreground ?? [solid(ctx, fontRef, link ? 'hlink' : 'tx1')],
    ...(link ? { hyperlink: link } : {})
  }
  return style
}

export function textLayer(ctx: SlideContext, sources: Element[], body: Element, size?: Size) {
  const { title, style } = masterStyle(ctx, sources)
  const bodies = [body, ...sources.slice(1).map((shape) => child(shape, 'txBody'))]
  const bodyPr = bodies.map((item) => child(item, 'bodyPr'))
  const fontRef = path(sources[0], 'style', 'fontRef')
  const paragraphs = children(body, 'p')
  const runs: StyleRun[] = []
  const textParagraphs: TextParagraphStyle[] = []
  let text = ''
  let firstProps: Array<Element | undefined> = []
  for (const [index, paragraph] of paragraphs.entries()) {
    if (index) text += '\n'
    const pPr = child(paragraph, 'pPr')
    const level = Math.min(8, Math.max(0, Math.floor(num(pPr, 'lvl'))))
    const key = 'lvl' + String(level + 1) + 'pPr'
    const props = [
      pPr,
      ...bodies.flatMap((item) => [path(item, 'lstStyle', key), path(item, 'lstStyle', 'defPPr')]),
      child(style, key),
      path(ctx.presentation.root, 'defaultTextStyle', key)
    ]
    if (!index) firstProps = props
    appendParagraph(ctx, textParagraphs, paragraph, props, level, firstProps)
    for (const item of children(paragraph)) {
      const run =
        item.localName === 'AlternateContent'
          ? (path(item, 'Choice', 'r') ?? path(item, 'Fallback', 'r'))
          : item
      if (!run) continue
      if (run.localName === 'br') {
        text += '\n'
        lineBreak(textParagraphs)
        continue
      }
      const content = child(run, 't')?.textContent
      if (!content) continue
      const start = text.length
      text += content
      runs.push({
        start,
        length: content.length,
        style: runStyle(ctx, run, props, title, fontRef, size)
      })
    }
  }
  if (!runs.length) return
  const base = { ...runs[0].style }
  delete base.hyperlink
  const styleRuns = runs.filter((run) => !isEqual(run.style, base))
  const align = inheritedAttr(firstProps, 'algn')
  const anchor = inheritedAttr(bodyPr, 'anchor')
  const alignEdge = anchor === 'b' ? 'BOTTOM' : 'TOP'
  const props: Partial<SceneNode> = {
    text,
    styleRuns,
    fontFamily: base.fontFamily,
    fontWeight: base.fontWeight,
    fontSize: base.fontSize,
    fills: base.fills,
    italic: base.italic,
    textDecoration: base.textDecoration,
    letterSpacing: base.letterSpacing,
    textParagraphs,
    textAutoResize: 'NONE',
    textAlignHorizontal: alignment(align),
    textAlignVertical: anchor === 'ctr' ? 'CENTER' : alignEdge,
    lineHeight: spacing(ctx, firstProps.map((item) => child(item, 'lnSpc')).find(Boolean))
  }
  const insets = {
    left: inheritedNumber(bodyPr, 'lIns', 91440) * ctx.scale,
    right: inheritedNumber(bodyPr, 'rIns', 91440) * ctx.scale,
    top: inheritedNumber(bodyPr, 'tIns', 45720) * ctx.scale,
    bottom: inheritedNumber(bodyPr, 'bIns', 45720) * ctx.scale
  }
  return { props, insets }
}

export function textBox(
  width: number,
  height: number,
  { left, top, right, bottom }: { left: number; top: number; right: number; bottom: number }
) {
  return {
    x: left,
    y: top,
    width: Math.max(1, width - left - right),
    height: Math.max(1, height - top - bottom)
  }
}

export function plainText(body: Parent) {
  return children(body, 'p')
    .map((p) =>
      children(p)
        .map((item) => (item.localName === 'br' ? '\n' : (child(item, 't')?.textContent ?? '')))
        .join('')
    )
    .join('\n')
}
