import { expect, test } from 'bun:test'

import { strFromU8, unzipSync } from 'fflate'

import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import type { SceneGraph, TextParagraphStyle } from '@open-pencil/scene-graph'
import { slideRows } from '@open-pencil/scene-graph/slides'
import {
  paragraphStylesAfterEdit,
  textListItems,
  withListType,
  withIndentation
} from '@open-pencil/scene-graph/text'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createDocumentGraph } from '#core/editor/document-settings'
import { renderNodesToPPTX } from '#core/io/formats/pptx/export'
import { readPPTXDocument } from '#core/io/formats/pptx/import'
import { all, children, find, xml } from '#core/io/formats/pptx/opc'

const words = 'Design\nEngineering\nDetails\nSales\nEnd'
const paragraphs: TextParagraphStyle[] = [
  {
    listType: 'UNORDERED',
    indentation: 1,
    office: { margin: 54, indent: -54, bullet: '–' },
    listSpacing: 8
  },
  {
    listType: 'ORDERED',
    indentation: 2,
    office: { margin: 117, indent: -45, numbering: 'arabicPeriod', startAt: 4 }
  },
  { listType: 'NONE', indentation: 2, office: { margin: 117, indent: 0, continuation: true } },
  {
    listType: 'ORDERED',
    indentation: 2,
    office: { margin: 117, indent: -45, numbering: 'arabicPeriod' },
    paragraphSpacing: 28
  },
  { listType: 'NONE', indentation: 1, office: { margin: 0, indent: 0, alignment: 'RIGHT' } }
]
function firstSlide(graph: SceneGraph) {
  const page = graph.getPages()[0]
  return slideRows(graph, page.id).flat()[0]
}
function verify(graph: SceneGraph) {
  const [text] = graph.getChildren(firstSlide(graph).id)
  expect(text.text).toBe(words)
  expect(text.textParagraphs).toHaveLength(5)
  const items = textListItems(text.text, text.textParagraphs)
  expect(items.map((i) => i.marker)).toEqual(['–', '4.', '5.'])
  expect(text.textParagraphs[1].office?.margin).toBeCloseTo(117, 1)
  expect(text.textParagraphs[1].office?.indent).toBeCloseTo(-45, 1)
  expect(text.textParagraphs[2].office?.continuation).toBe(true)
  expect(text.textParagraphs[3].paragraphSpacing).toBeCloseTo(28, 1)
  expect(text.textParagraphs[4].office?.alignment).toBe('RIGHT')
  expect(text.styleRuns.some((r) => r.style.hyperlink?.type === 'URL')).toBe(true)
}

test('Office numbering and per-item marker overrides reset when a user changes list type or indentation', () => {
  const newStyles = paragraphStylesAfterEdit(paragraphs, words, 18, 18, '\n')
  expect(
    textListItems(words.replace('Engineering', 'Engineering\n'), newStyles).map(
      (item) => item.marker
    )
  ).toEqual(['–', '4.', '5.', '6.'])
  expect(withListType(paragraphs[0], 'ORDERED').office).toBeUndefined()
  expect(withIndentation(paragraphs[0], 2).office).toBeUndefined()
  expect(withIndentation(paragraphs[0], 1).office).toEqual(paragraphs[0].office)
})

test('PPTX → .deck → PPTX preserves paragraph tags, inline styling, soft breaks and link relationships', async () => {
  const graph = createDocumentGraph('slides', 'light')
  graph.createNode('TEXT', firstSlide(graph).id, {
    width: 1080,
    height: 640,
    textAutoResize: 'NONE',
    text: words,
    textParagraphs: paragraphs,
    styleRuns: [
      { start: 0, length: 6, style: { fontWeight: 700 } },
      { start: 7, length: 11, style: { italic: true } },
      {
        start: 19,
        length: 7,
        style: { hyperlink: { type: 'URL', value: 'https://example.org/details' } }
      }
    ]
  })
  await initCodec()
  let input = graph
  for (let round = 0; round < 2; round++) {
    const bytes = expectDefined(
      await renderNodesToPPTX(input, input.getPages()[0].id, [firstSlide(input).id])
    )
    const slide = unzipSync(bytes)['ppt/slides/slide1.xml']
    const body = find(xml(slide), 'txBody')
    const rows = children(body, 'p')
    expect(rows).toHaveLength(4)
    expect(rows.every((p) => children(p, 'pPr').length === 1)).toBe(true)
    expect(all(body, 'br')).toHaveLength(1)
    expect(all(body, 'buAutoNum')).toHaveLength(2)
    expect(strFromU8(slide)).toContain('startAt="4"')
    const restored = readPPTXDocument({ data: bytes })
    verify(restored)
    const archive = await exportFigFile(restored)
    input = await parseFigFile(archive.slice().buffer as ArrayBuffer)
    verify(input)
  }
}, 30000)
