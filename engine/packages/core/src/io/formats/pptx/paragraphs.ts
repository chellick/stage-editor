import type { SceneNode, TextParagraphStyle } from '@open-pencil/scene-graph'
import {
  listNumberFormat,
  paragraphSpacingAt,
  paragraphStyleAt,
  textListItems,
  type TextListItem
} from '@open-pencil/scene-graph/text'

import { add, child, children, type Element } from './opc'

const NUMBERING = {
  DECIMAL: 'arabicPeriod',
  LOWER_ALPHA: 'alphaLcPeriod',
  LOWER_ROMAN: 'romanLcPeriod'
}
const ALIGN = { LEFT: 'l', RIGHT: 'r', CENTER: 'ctr', JUSTIFIED: 'just' }

function listMarker(props: Element, style: TextParagraphStyle, item: TextListItem | undefined) {
  if (!item) {
    add(props, 'a:buNone')
    return
  }
  if (item.listType === 'ORDERED') {
    const type = style.office?.numbering ?? NUMBERING[listNumberFormat(item.level)]
    const marker = add(props, 'a:buAutoNum', { type })
    if (item.startsList) marker.setAttribute('startAt', String(style.office?.startAt ?? 1))
    return
  }
  if (item.listType === 'CHECKLIST') {
    add(props, 'a:buChar', { char: item.checked ? '☑' : '☐' })
    return
  }
  add(props, 'a:buChar', { char: item.marker })
}

function setParagraph(
  props: Element,
  node: SceneNode,
  row: number,
  endRow: number,
  item: TextListItem | undefined,
  unit: number
) {
  const style = paragraphStyleAt(node.textParagraphs, row)
  const office = style.office
  const gap =
    paragraphStyleAt(node.textParagraphs, endRow + 1).listType !== 'NONE' && item
      ? 'listSpacing'
      : 'paragraphSpacing'
  const spacing = paragraphSpacingAt(node, endRow, gap)
  const after = Math.max(0, Math.round((spacing * unit) / 127))
  const defaultIndent = node.fontSize * 1.5
  const left = item ? (item.level - Number(node.hangingList)) * defaultIndent : 0
  const indent = item ? -defaultIndent : paragraphSpacingAt(node, row, 'paragraphIndent')
  props.setAttribute('algn', ALIGN[office?.alignment ?? node.textAlignHorizontal])
  props.setAttribute('marL', String(Math.round(unit * (office?.margin ?? left))))
  props.setAttribute('indent', String(Math.round(unit * (office?.indent ?? indent))))
  if (item || office) props.setAttribute('lvl', String(Math.max(0, style.indentation - 1)))
  const keep = children(props).filter(
    (el) => el.localName === 'defRPr' || el.localName === 'extLst'
  )
  for (const el of children(props)) if (el.localName !== 'lnSpc') props.removeChild(el)
  if (after > 0) add(add(props, 'a:spcAft'), 'a:spcPts', { val: after })
  listMarker(props, style, item)
  for (const el of keep) props.appendChild(el)
}

/** A run straddling a newline can leave literal line breaks and multiple pPr nodes in a
 * PptxGenJS paragraph. Split those runs before matching gradients or assigning list levels.
 * Retain the original a:rPr including embedded hyperlink relationship IDs. */
function normalize(body: Element, node: SceneNode) {
  const groups: { paragraph: Element; row: number; endRow: number }[] = []
  let row = -1
  const start = () => {
    row++
    const last = groups.at(-1)
    if (last && node.textParagraphs[row]?.office?.continuation) {
      last.endRow = row
      add(last.paragraph, 'a:br')
      return last.paragraph
    }
    const paragraph = add(body, 'a:p')
    groups.push({ paragraph, row, endRow: row })
    return paragraph
  }
  for (const source of children(body, 'p')) {
    let paragraph = start()
    for (const run of children(source, 'r')) {
      const text = child(run, 't')?.textContent ?? ''
      for (const [index, line] of text.split(/\r?\n/).entries()) {
        if (index > 0) paragraph = start()
        if (!line) continue
        const part = run.cloneNode(true) as Element
        const content = child(part, 't')
        if (content) content.textContent = line
        paragraph.appendChild(part)
      }
    }
    body.removeChild(source)
  }
  return groups
}

export function textParagraphs(shape: Element, node: SceneNode, pxPerInch: number) {
  const body = child(shape, 'txBody')
  if (!body || node.type !== 'TEXT') return
  const original = child(body, 'p')
  const template = child(original, 'pPr')
  const ending = child(original, 'endParaRPr')
  if (
    !node.text.includes('\n') &&
    !node.textParagraphs.length &&
    !node.paragraphIndent &&
    children(original, 'pPr').length <= 1
  )
    return
  const items = new Map(
    textListItems(node.text, node.textParagraphs).map((item) => [item.paragraph, item])
  )
  for (const { paragraph, row, endRow } of normalize(body, node)) {
    const runs = children(paragraph)
    const props = template ? (template.cloneNode(true) as Element) : add(paragraph, 'a:pPr')
    if (template) paragraph.appendChild(props)
    for (const run of runs) paragraph.appendChild(run)
    setParagraph(props, node, row, endRow, items.get(row), 914400 / pxPerInch)
    if (ending) paragraph.appendChild(ending.cloneNode(true))
  }
}
