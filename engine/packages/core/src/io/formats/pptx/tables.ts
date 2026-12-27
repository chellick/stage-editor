import type PptxGenJS from 'pptxgenjs'

import type { SceneNode } from '@open-pencil/scene-graph'

import { readTable, tableBoxes } from '#core/io/table'

import { inch, nodeBox, pt, type PPTXGeometryContext } from './geometry'
import { child, find, type Element } from './opc'
import { objectName, type PowerPointSlide } from './pictures'

/** One editable DrawingML table. PptxGenJS inserts the covered cells itself. */
export function tableObject(
  ctx: PPTXGeometryContext & { slide: PptxGenJS.Slide; page: PowerPointSlide },
  node: SceneNode
) {
  const data = readTable(node)
  if (!data || node.rotation || node.flipX || node.flipY) return false
  const box = nodeBox(ctx, node)
  if (box.rotate || box.flipH) return false
  const { rows, widths, heights } = tableBoxes(data, node)
  const items: PptxGenJS.TableRow[] = rows.map((row) =>
    row.map((cell) => {
      const line: PptxGenJS.BorderProps = {
        type: 'solid',
        color: cell.border.slice(1),
        pt: pt(ctx, cell.line)
      }
      const off: PptxGenJS.BorderProps = { type: 'none', pt: 0 }
      const borders:
        | PptxGenJS.BorderProps
        | [
            PptxGenJS.BorderProps,
            PptxGenJS.BorderProps,
            PptxGenJS.BorderProps,
            PptxGenJS.BorderProps
          ] = data.lines === 'rows' ? [off, off, line, off] : line
      const margin = inch(ctx, cell.margin)
      return {
        text: cell.text,
        options: {
          fill: { color: cell.fill.slice(1) },
          color: cell.ink.slice(1),
          fontSize: Math.max(1, pt(ctx, cell.size)),
          fontFace: cell.font,
          bold: cell.bold,
          margin: [0, margin, 0, margin],
          align: cell.align,
          valign: 'middle',
          colspan: cell.colSpan,
          rowspan: cell.rowSpan,
          border: data.lines === 'none' ? off : borders
        }
      }
    })
  )
  ctx.slide.addTable(items, {
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
    objectName: objectName(ctx.page, node),
    autoPage: false,
    margin: 0,
    colW: widths.map((w) => (w * box.w) / node.width),
    rowH: heights.map((h) => (h * box.h) / node.height)
  })
  return true
}

/** Preserve native first row and alternate rows when the table is reopened. */
export function setTableOptions(shape: Element, node: SceneNode) {
  const table = child(find(shape, 'tbl'), 'tblPr')
  if (!table) return
  const data = readTable(node)
  if (!data) return
  table.setAttribute('firstRow', data.header ? '1' : '0')
  table.setAttribute('bandRow', data.banded ? '1' : '0')
}
