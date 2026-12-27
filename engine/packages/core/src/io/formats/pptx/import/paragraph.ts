import type { TextParagraphStyle } from '@open-pencil/scene-graph'
import type { OfficeParagraph } from '@open-pencil/scene-graph/text'

import {
  attr,
  child,
  children,
  num,
  path,
  type Element,
  type Parent
} from '#core/io/formats/pptx/opc'

import { inheritedAttr, inheritedNumber, type SlideContext } from './context'

type Properties = Array<Element | undefined>
export function alignment(align: string) {
  if (align === 'ctr') return 'CENTER'
  if (align === 'r') return 'RIGHT'
  if (align.startsWith('just')) return 'JUSTIFIED'
  return 'LEFT'
}
function bullet(props: Properties) {
  return props
    .map((item) =>
      children(item).find((c) =>
        ['buChar', 'buAutoNum', 'buNone', 'buBlip'].includes(c.localName ?? '')
      )
    )
    .find(Boolean)
}
function numbering(office: OfficeParagraph, bu: Parent) {
  if (bu?.localName === 'buChar') {
    const glyph = attr(bu, 'char')
    // Some PowerPoint themes use Wingdings private characters without a Unicode fallback.
    office.bullet = /[\uE000-\uF8FF]/u.test(glyph) ? '•' : glyph.slice(0, 16)
  }
  if (bu?.localName === 'buAutoNum') {
    const style = attr(bu, 'type')
    office.numbering =
      /^(?:arabic|alphaLc|alphaUc|romanLc|romanUc)(?:Period|Plain|ParenR|ParenBoth)$/.test(style)
        ? style
        : 'arabicPeriod'
    if (bu.hasAttribute('startAt'))
      office.startAt = Math.min(32767, Math.max(1, Math.floor(num(bu, 'startAt', 1))))
  }
}
function spacing(ctx: SlideContext, props: Properties, paragraph: Element) {
  const font =
    inheritedNumber(
      [path(paragraph, 'r', 'rPr'), ...props.map((item) => child(item, 'defRPr'))],
      'sz',
      1800
    ) *
    127 *
    ctx.scale
  const gap = (name: string) => {
    const source = props.map((item) => child(item, name)).find(Boolean)
    const points = child(source, 'spcPts')
    const px = points
      ? num(points, 'val') * 127 * ctx.scale
      : (num(child(source, 'spcPct'), 'val') * font * 1.16) / 100000
    return Math.max(0, Math.min(1e7, px))
  }
  return { before: gap('spcBef'), after: gap('spcAft') }
}
function gap(style: TextParagraphStyle, pixels: number) {
  style.paragraphSpacing = pixels
  style.listSpacing = pixels
}

/** A DrawingML paragraph has both spacing before and after. Store the resulting physical
 * gap after the preceding paragraph, as Stage and Figma do. Ignore leading space on the first. */
export function appendParagraph(
  ctx: SlideContext,
  styles: TextParagraphStyle[],
  paragraph: Element,
  props: Properties,
  level: number,
  initial: Properties
) {
  const bu = bullet(props)
  const listType = bu?.localName === 'buAutoNum' ? 'ORDERED' : 'UNORDERED'
  const isList = !!bu && bu.localName !== 'buNone'
  const current: TextParagraphStyle = {
    listType: isList ? listType : 'NONE',
    indentation: Math.min(5, level + 1)
  }
  const distance = (field: string) =>
    Math.max(-1e7, Math.min(1e7, inheritedNumber(props, field) * ctx.scale))
  const office: OfficeParagraph = { margin: distance('marL'), indent: distance('indent') }
  const align = alignment(inheritedAttr(props, 'algn'))
  if (align !== alignment(inheritedAttr(initial, 'algn'))) office.alignment = align
  if (isList && office.indent === 0 && office.margin === 0) {
    // A list without an explicit tab stop still needs room for its marker.
    const spacing = 342900 * ctx.scale
    office.margin = (level + 1) * spacing
    office.indent = -spacing
  }
  if (isList || office.indent || office.margin || office.alignment) {
    numbering(office, bu)
    current.office = office
  }
  const { before, after } = spacing(ctx, props, paragraph)
  const prior = styles.at(-1)
  if (prior && before) gap(prior, before + (prior.paragraphSpacing ?? 0))
  if (after) gap(current, after)
  styles.push(current)
}
export function lineBreak(styles: TextParagraphStyle[]) {
  const previous = styles.at(-1)
  if (!previous) return
  const office = previous.office
  const continuation: TextParagraphStyle = {
    listType: 'NONE',
    indentation: previous.indentation,
    office: {
      margin: office?.margin ?? 0,
      indent: 0,
      alignment: office?.alignment,
      continuation: true
    }
  }
  if (previous.paragraphSpacing) gap(continuation, previous.paragraphSpacing)
  gap(previous, 0)
  styles.push(continuation)
}
