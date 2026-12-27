import * as v from 'valibot'

import type { SceneNode } from '@open-pencil/scene-graph'
import { colorToFill, colorToSRGBHex } from '@open-pencil/scene-graph/color'
import { tableSchema, TABLE_LIMITS, type TableCellStyle } from '@open-pencil/scene-graph/slides'

import {
  attr,
  child,
  children,
  num,
  yes,
  type Element,
  type Parent
} from '#core/io/formats/pptx/opc'
import { cellTag, tagTable } from '#core/io/table'

import type { SlideContext } from './context'
import { textBox, textLayer } from './text'
import { paints, solid } from './theme'

function widths(elements: Element[], key: string, size: number) {
  const values = elements.map((item) => Math.max(1, num(item, key, 1)))
  const total = values.reduce((sum, value) => sum + value, 0)
  return values.map((value) => (value * size) / total)
}

// PowerPoint's default medium style separates cells with white one-point rules.
// Prefer an explicit side, even when it disables the theme border.
function borders(ctx: SlideContext, cell: Parent, medium: boolean) {
  const edges = children(cell).filter((line) =>
    ['lnL', 'lnR', 'lnT', 'lnB'].includes(line.localName ?? '')
  )
  const visible = edges.filter((line) => !child(line, 'noFill') && num(line, 'w', 1) > 0)
  const line = visible[0]
  if (!line && (!medium || edges.length)) return
  const fill = line ? (paints(ctx, line)?.[0] ?? colorToFill('#d0d5dd')) : colorToFill('#ffffff')
  const thickness = Math.max(0.5, Math.min(2048, num(line, 'w', 12700) * ctx.scale))
  return {
    fill,
    thickness,
    horizontal:
      !!line && !visible.some((edge) => edge.localName === 'lnL' || edge.localName === 'lnR')
  }
}

/** A DrawingML table becomes a frame of editable cells. Respect gridSpan and rowSpan,
 * including continuation cells that would otherwise paint over a merged cell. */
export function table(ctx: SlideContext, frame: SceneNode, tbl: Element) {
  const rows = children(tbl, 'tr')
  const columns = widths(children(child(tbl, 'tblGrid'), 'gridCol'), 'w', frame.width)
  const heights = widths(rows, 'h', frame.height)
  const props = child(tbl, 'tblPr')
  const themeId = child(props, 'tableStyleId')?.textContent?.trim().toUpperCase()
  const medium = themeId === '{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}'
  const sample =
    rows.length * columns.length <= TABLE_LIMITS.cells &&
    columns.length <= TABLE_LIMITS.columns &&
    rows.length <= TABLE_LIMITS.rows
  const values = sample ? rows.map(() => columns.map(() => '')) : []
  const styles: Record<string, TableCellStyle> = {}
  const cells = new Map<SceneNode, string>()
  const hex = (fill: SceneNode['fills'][number] | undefined) =>
    fill?.type === 'SOLID' ? colorToSRGBHex(fill.color, ctx.graph.documentColorSpace) : undefined
  const rules: { value: 'none' | 'rows' | 'all' } = { value: 'none' }
  function record(
    target: SceneNode,
    index: number,
    col: number,
    cell: Element,
    text: ReturnType<typeof textLayer>,
    border: ReturnType<typeof borders>
  ) {
    const tc = child(cell, 'tcPr')

    const key = index + ':' + col
    const base = text?.props
    const align = base?.textAlignHorizontal
    values[index][col] = base?.text ?? ''
    cells.set(target, key)
    const natural = align === 'CENTER' ? 'center' : 'left'
    styles[key] = {
      rowSpan: Math.min(rows.length - index, Math.max(1, num(cell, 'rowSpan', 1))),
      colSpan: Math.min(columns.length - col, Math.max(1, num(cell, 'gridSpan', 1))),
      fill: hex(target.fills[0]),
      ink: hex(base?.fills?.[0]),
      border: hex(border?.fill),
      line: border?.thickness,
      margin: Math.max(0, num(tc, 'marL', 91440) * ctx.scale),
      size: base?.fontSize,
      font: base?.fontFamily,
      bold: (base?.fontWeight ?? 400) >= 600,
      align: align === 'RIGHT' ? 'right' : natural
    }
    if (border) {
      if (!border.horizontal) rules.value = 'all'
      else if (rules.value === 'none') rules.value = 'rows'
    }
  }
  function addText(
    target: SceneNode,
    cell: Element,
    text: ReturnType<typeof textLayer>,
    header: boolean
  ) {
    const tc = child(cell, 'tcPr'),
      body = child(cell, 'txBody')
    if (!text) return
    const inset = {
      left: num(tc, 'marL', 91440) * ctx.scale,
      right: num(tc, 'marR', 91440) * ctx.scale,
      top: num(tc, 'marT', 45720) * ctx.scale,
      bottom: num(tc, 'marB', 45720) * ctx.scale
    }
    const headerStyle =
      header && !child(child(child(body, 'p'), 'r'), 'rPr')
        ? { fontWeight: 700, fills: [colorToFill('#ffffff')] }
        : {}
    const anchor = attr(tc, 'anchor')
    let vertical = text.props.textAlignVertical
    if (anchor === 'ctr') vertical = 'CENTER'
    if (anchor === 'b') vertical = 'BOTTOM'
    ctx.graph.createNode('TEXT', target.id, {
      ...text.props,
      name: text.props.text,
      ...textBox(target.width, target.height, inset),
      textAlignVertical: vertical,
      ...headerStyle
    })
  }
  function populate() {
    let y = 0
    for (const [index, row] of rows.entries()) {
      let x = 0
      const header = index === 0 && yes(props, 'firstRow')
      const stripe = yes(props, 'bandRow') && index % 2 === 1
      for (const [col, cell] of children(row, 'tc').entries()) {
        if (col >= columns.length) break
        const left = x
        x += columns[col]
        if (yes(cell, 'hMerge') || yes(cell, 'vMerge')) continue
        const width = columns
          .slice(col, col + Math.max(1, num(cell, 'gridSpan', 1)))
          .reduce((a, b) => a + b, 0)
        const height = heights
          .slice(index, index + Math.max(1, num(cell, 'rowSpan', 1)))
          .reduce((a, b) => a + b, 0)
        const tc = child(cell, 'tcPr')
        const body = child(cell, 'txBody')
        const text = body ? textLayer(ctx, [cell], body) : undefined
        const fallback = header
          ? solid(ctx, null, 'accent1')
          : colorToFill(stripe ? '#edf2f8' : '#ffffff')
        const border = borders(ctx, tc, medium)
        const target = ctx.graph.createNode('FRAME', frame.id, {
          name: 'Cell ' + (index + 1) + '.' + (col + 1),
          x: left,
          y,
          width,
          height,
          clipsContent: false,
          fills: paints(ctx, tc) ?? [fallback],
          strokes:
            border && !border.horizontal
              ? [{ ...border.fill, align: 'INSIDE', weight: border.thickness / 2 }]
              : []
        })
        if (border?.horizontal)
          ctx.graph.createNode('RECTANGLE', target.id, {
            x: 0,
            y: height - border.thickness,
            width,
            height: border.thickness,
            name: 'Rule',
            fills: [border.fill],
            horizontalConstraint: 'STRETCH',
            verticalConstraint: 'MAX'
          })
        if (sample) record(target, index, col, cell, text, border)
        addText(target, cell, text, header)
      }
      y += heights[index]
    }
  }
  populate()
  if (!sample || !columns.length || !rows.length) return
  const data = v.safeParse(tableSchema, {
    rows: values,
    header: yes(props, 'firstRow'),
    banded: yes(props, 'bandRow'),
    align: 'auto',
    color: styles['0:0']?.fill ?? '#7054E8',
    fontSize: styles['1:0']?.size ?? styles['0:0']?.size ?? 30,
    lines: rules.value,
    widths: columns,
    heights,
    cells: styles
  })
  if (!data.success) return
  tagTable(ctx.graph, frame, data.output)
  for (const [panel, key] of cells) {
    ctx.graph.updateNode(panel.id, {
      pluginData: cellTag(key),
      locked: true,
      horizontalConstraint: 'SCALE',
      verticalConstraint: 'SCALE',
      strokes: rules.value === 'all' ? panel.strokes : []
    })
  }
}
