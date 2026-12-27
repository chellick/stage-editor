import { describe, expect, test } from 'bun:test'

import { createSlide, slideRows, defaultSlideSettings } from '@open-pencil/scene-graph/slides'
import { setDocumentThumbnail } from '@open-pencil/scene-graph/thumbnail'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createDocumentGraph } from '#core/editor/document-settings'
import { documentThumbnailSubject, figThumbnailPageId } from '#core/io/formats/fig/thumbnail-page'

describe('FIG thumbnail page selection', () => {
  test('prefers an exact Cover page case-insensitively', () => {
    expect(
      figThumbnailPageId([
        { id: 'first', name: 'Cover archive' },
        { id: 'exact', name: '  COVER  ' },
        { id: 'last', name: 'Cover v2' }
      ])
    ).toBe('exact')
  })

  test('uses the first page containing Cover when no exact match exists', () => {
    expect(
      figThumbnailPageId([
        { id: 'unrelated', name: 'Homepage' },
        { id: 'first-cover', name: '✨ Project cover' },
        { id: 'second-cover', name: 'Cover archive' }
      ])
    ).toBe('first-cover')
  })

  // Live Figma 2026-10-25: a file saved with pages "Page 1" and "Second" and no Cover page embeds
  // a thumbnail of "Page 1".
  test('uses the first page when there is no Cover page, as Figma does', () => {
    expect(
      figThumbnailPageId([
        { id: 'first', name: 'Page 1' },
        { id: 'second', name: 'Second' }
      ])
    ).toBe('first')
    expect(figThumbnailPageId([])).toBeUndefined()
  })
})

test('a deck uses the first presented slide as cover unless the author selected another', () => {
  const graph = createDocumentGraph('slides', 'light')
  const pageId = graph.getPages()[0].id
  const [first] = slideRows(graph, pageId).flat()
  const second = createSlide(graph, expectDefined(first.parentId, 'row'))
  expect(documentThumbnailSubject(graph)).toEqual({ pageId, nodeIds: [first.id] })
  graph.updateNode(first.id, { slide: { ...defaultSlideSettings(), skipped: true } })
  expect(documentThumbnailSubject(graph)).toEqual({ pageId, nodeIds: [second.id] })
  graph.updateNode(second.id, { visible: false })
  expect(documentThumbnailSubject(graph)).toBeNull()
  setDocumentThumbnail(graph, first.id)
  expect(documentThumbnailSubject(graph)).toEqual({ pageId, nodeIds: [first.id] })
})
