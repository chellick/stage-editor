import { beforeAll, expect, test } from 'bun:test'

import { strFromU8, unzipSync } from 'fflate'

import { createDocumentGraph, createEditor } from '@open-pencil/core'
import { renderNodesToPPTX } from '@open-pencil/core/io'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { parseFigBuffer } from '@open-pencil/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import type { SceneGraph } from '@open-pencil/scene-graph'
import {
  slideRows,
  defaultSlideSettings,
  notesFromParagraphs,
  noteParagraphs,
  NOTE_MARK
} from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

import { readPPTXDocument } from '#core/io/formats/pptx/import'

beforeAll(initCodec)

const data = notesFromParagraphs([
  {
    kind: 'paragraph',
    depth: 0,
    runs: [
      { text: 'Тема 🥁 ', format: NOTE_MARK.bold | NOTE_MARK.underline },
      { text: '<план>', format: NOTE_MARK.italic }
    ]
  },
  { kind: 'bullet', depth: 0, runs: [{ text: 'First', format: NOTE_MARK.highlight }] },
  { kind: 'number', depth: 1, runs: [{ text: 'Question', format: NOTE_MARK.strike }] },
  { kind: 'bullet', depth: 0, runs: [{ text: 'Second', format: 0 }] },
  { kind: 'paragraph', depth: 0, runs: [] },
  {
    kind: 'paragraph',
    depth: 0,
    runs: [{ text: 'Last', format: NOTE_MARK.code | NOTE_MARK.superscript }]
  }
])
const first = (graph: SceneGraph) => slideRows(graph, graph.getPages()[0].id).flat()[0]
function example() {
  const graph = createDocumentGraph('slides', 'light')
  graph.updateNode(first(graph).id, { slide: { ...defaultSlideSettings(), ...data } })
  return graph
}
test('speaker notes use UTF-16 offsets and preserve blank paragraphs and nested list styles', () => {
  expect(data.notes).toBe('Тема 🥁 <план>\nFirst\nQuestion\nSecond\n\nLast')
  expect(data.notesFormat?.marks[0]).toEqual({ start: 0, length: 8, format: 9 })
  expect(notesFromParagraphs(noteParagraphs(data.notes, data.notesFormat))).toEqual(data)
})
test('native .deck notes survive read, full-slide clipboard and formatting-only edits with undo', async () => {
  const graph = example()
  const bytes = await exportFigFile(graph)
  const native = parseFigBuffer(bytes.slice().buffer).nodeChanges.find((n) => n.type === 'SLIDE')
  expect(native?.slideSpeakerNotes).toContain('"listType":"number"')
  const imported = await parseFigFile(bytes)
  const slide = first(imported)
  expect(slide.slide).toMatchObject(data)
  const editor = createEditor()
  try {
    editor.replaceGraph(imported)
    editor.select([slide.id])
    const payload = await editor.prepareCopy()
    await editor.pasteFromHTML(payload.html)
    const [, copy] = slideRows(imported, imported.getPages()[0].id).flat()
    expect(copy.slide).toMatchObject(data)
    editor.setSlideNotes(slide.id, data.notes, null)
    expect(first(imported).slide?.notesFormat).toBeUndefined()
    editor.undo.undo()
    expect(first(imported).slide).toMatchObject(data)
    editor.undo.redo()
    const changed = await parseFigFile(await exportFigFile(imported))
    expect(first(changed).slide?.notes).toBe(data.notes)
    expect(first(changed).slide?.notesFormat).toBeUndefined()
    expect(slideRows(changed, changed.getPages()[0].id).flat()[1].slide).toMatchObject(data)
  } finally {
    editor.dispose()
  }
})
test('PPTX note paragraphs remain native, editable and formatted after reopening', async () => {
  const graph = example()
  const bytes = expectDefined(
    await renderNodesToPPTX(graph, graph.getPages()[0].id, [first(graph).id])
  )
  const raw = strFromU8(unzipSync(bytes)['ppt/notesSlides/notesSlide1.xml'])
  expect(raw).toContain('a:highlight')
  expect(raw).toContain('a:buAutoNum')
  expect(raw).toContain('&lt;план')
  expect(first(readPPTXDocument({ data: bytes })).slide).toMatchObject(data)
})
