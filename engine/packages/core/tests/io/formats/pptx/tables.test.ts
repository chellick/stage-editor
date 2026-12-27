import { expect, test } from 'bun:test'

import { strFromU8, unzipSync } from 'fflate'

import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { slideRows, type SlideTable } from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createDocumentGraph } from '#core/editor/document-settings'
import { exportFigFile, parseFigFile } from '#core/io/formats/fig'
import { renderNodesToPPTX } from '#core/io/formats/pptx/export'
import { readPPTXDocument } from '#core/io/formats/pptx/import'
import { readTable, renderTable, isTableCell, detachTable } from '#core/io/table'

function sample(merged = false) {
  const graph = createDocumentGraph('slides', 'light')
  const page = graph.getPages()[0]
  const [slide] = slideRows(graph, page.id).flat()
  const frame = graph.createNode('FRAME', slide.id, {
    width: 1200,
    height: 500,
    x: 200,
    y: 90,
    name: 'Таблица'
  })
  const data: SlideTable = {
    rows: [
      ['Name & totals', merged ? '' : 'Q2', 'Q3'],
      ['Север', '100', '14,5'],
      [merged ? '' : 'Юг', '-30', '0']
    ],
    header: true,
    banded: true,
    color: '#7733EE',
    align: 'auto',
    fontSize: 32,
    lines: 'all',
    widths: [540, 330, 330],
    ...(merged
      ? {
          cells: {
            '0:0': { colSpan: 2 },
            '1:0': { rowSpan: 2 },
            '2:2': { bold: true, fill: '#BBFFCD' }
          }
        }
      : {})
  }
  renderTable(graph, frame, data)
  return { graph, page, slide, frame, data }
}
for (const merged of [false, true])
  test('PowerPoint table with spans ' + merged, async () => {
    const { graph, page, slide, data } = sample(merged)
    const bytes = expectDefined(await renderNodesToPPTX(graph, page.id, [slide.id]), 'bytes')
    const xml = strFromU8(unzipSync(bytes)['ppt/slides/slide1.xml'])
    expect(xml).toContain('<a:tbl>')
    expect(xml).toContain('name="Таблица"')
    if (merged) {
      expect(xml).toContain('gridSpan="2"')
      expect(xml).toContain('vMerge="1"')
    }
    const target = readPPTXDocument({ data: bytes })
    const [first] = slideRows(target, target.getPages()[0].id).flat()
    const [frame] = target.getChildren(first.id)
    const actual = readTable(frame)
    expect(actual?.rows).toEqual(data.rows)
    expect(actual?.header).toBe(true)
    expect(actual?.color).toBe(data.color)
    expect(actual?.banded).toBe(true)
    expect(actual?.widths?.[0]).toBeCloseTo(540, 0)
    if (merged) {
      expect(actual?.cells?.['0:0'].colSpan).toBe(2)
      expect(actual?.cells?.['1:0'].rowSpan).toBe(2)
      expect(actual?.cells?.['2:2'].fill).toBe('#BBFFCD')
    }
  })
test('native transfer keeps rows, styling and overlays while edits are recoverable', async () => {
  const { graph, frame, data } = sample(true)
  graph.createNode('TEXT', frame.id, { text: 'Annotation' })
  renderTable(graph, frame, data)
  expect(graph.getChildren(frame.id).filter(isTableCell)).toHaveLength(7)
  expect(graph.getChildren(frame.id).at(-1)?.text).toBe('Annotation')
  expect(() => renderTable(graph, frame, { ...data, rows: [] })).toThrow()
  await initCodec()
  const parsed = await parseFigFile((await exportFigFile(graph)).slice().buffer as ArrayBuffer)
  const [slide] = slideRows(parsed, parsed.getPages()[0].id).flat()
  const [copy] = parsed.getChildren(slide.id)
  expect(readTable(copy)).toEqual(data)
  detachTable(parsed, copy)
  expect(readTable(copy)).toBeNull()
  expect(parsed.getChildren(copy.id).every((node) => !node.locked && !isTableCell(node))).toBe(true)
})

test('PowerPoint cell borders, padding and colors survive repeated editing', async () => {
  const { graph, page, slide, frame, data } = sample(false)
  const values = {
    ...data,
    cells: {
      '0:0': { border: '#124384', line: 2, margin: 13 },
      '1:2': { border: '#46D2B0', line: 1, margin: 0 }
    }
  }
  renderTable(graph, frame, values)
  const bytes = expectDefined(await renderNodesToPPTX(graph, page.id, [slide.id]))
  const restored = readPPTXDocument({ data: bytes })
  const [sheet] = slideRows(restored, restored.getPages()[0].id).flat()
  const [node] = restored.getChildren(sheet.id)
  const details = expectDefined(readTable(node))
  expect(details.lines).toBe('all')
  expect(details.cells?.['0:0'].border).toBe('#124384')
  expect(details.cells?.['0:0'].line).toBeCloseTo(2, 1)
  expect(details.cells?.['0:0'].margin).toBeCloseTo(13, 1)
  expect(details.cells?.['1:2'].margin).toBe(0)
  expect(details.cells?.['1:2'].border).toBe('#46D2B0')
})
