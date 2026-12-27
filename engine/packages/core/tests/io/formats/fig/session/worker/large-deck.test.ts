import { expect, test } from 'bun:test'

import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { createSlide, slideRows } from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createDocumentGraph } from '#core/editor/document-settings'
import { parseFigFileViaWorker } from '#core/io/formats/fig/read'
import { compactLayer, receiveDeckLayers, unpackLayer } from '#core/kiwi/fig/parse/compact'
import {
  createFigPopulationWorker,
  releaseFigPopulationWorker
} from '#core/kiwi/fig/population/client'

test.each(['first-page', 'none'] as const)(
  'a chunked deck opens with %s, is editable and writes back through the session worker',
  async (populate) => {
    await initCodec()
    const source = createDocumentGraph('slides', 'light')
    const [first] = slideRows(source, source.getPages()[0].id).flat()
    const row = expectDefined(first.parentId, 'row')
    for (let n = 0; n < 12; n++) {
      const slide = n ? createSlide(source, row) : first
      for (let i = 0; i < 50; i++) {
        source.createNode('RECTANGLE', slide.id, {
          name: 'Bar ' + n + ' ' + i,
          x: 20 * i,
          width: 16,
          height: 100 + 2 * i,
          fills: [colorToFill('#ff5c16')]
        })
      }
    }
    const caption = source.createNode('TEXT', first.id, {
      text: 'Look up',
      fills: [],
      visible: false
    })
    const restored = unpackLayer(structuredClone(compactLayer(caption)))
    expect(restored).toEqual(caption)
    expect(Object.keys(compactLayer(caption)[2]).length).toBeLessThan(30)
    expect(() => receiveDeckLayers().complete(10)).toThrow('Incomplete')
    const bytes = await exportFigFile(source)
    const opened = await parseFigFileViaWorker(bytes.slice().buffer, { populate })
    try {
      if (populate === 'none') {
        const reader = expectDefined(createFigPopulationWorker(opened), 'worker')
        expect(await reader.populate(opened.getPages()[0].id)).toBe(true)
      }
      const slides = slideRows(opened, opened.getPages()[0].id).flat()
      expect(slides).toHaveLength(12)
      const bars = opened.getChildren(slides[11].id)
      expect(bars).toHaveLength(50)
      expect(bars[49]?.name).toBe('Bar 11 49')
      expect(opened.getChildren(slides[0].id)[50].fills).toEqual([])
      opened.updateNode(bars[49].id, { name: 'Edited in the final batch' })
      opened.createNode('ELLIPSE', slides[11].id, { width: 64, height: 64 })
      const saved = await parseFigFile((await exportFigFile(opened)).slice().buffer)
      const last = slideRows(saved, saved.getPages()[0].id).flat()[11]
      expect(saved.getChildren(last.id)[49].name).toBe('Edited in the final batch')
      expect(saved.getChildren(last.id)[50].type).toBe('ELLIPSE')
    } finally {
      releaseFigPopulationWorker(opened)
    }
  },
  15000
)
