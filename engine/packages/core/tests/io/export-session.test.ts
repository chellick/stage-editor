import { expect, test } from 'bun:test'

import { encodeImage, imageFill, noiseImage } from '#core-tests/helpers/images'
import { unzipSync, strFromU8 } from 'fflate'

import { SceneGraph } from '@open-pencil/scene-graph'
import { computeImageHash } from '@open-pencil/scene-graph/images'
import { expectDefined } from '@open-pencil/test-support/assert'

import { getCanvasKit } from '#core/canvaskit'
import { exportView } from '#core/io/export-session'
import { exportPDFDocument } from '#core/io/formats/pdf/document'
import { renderNodesToPPTX } from '#core/io/formats/pptx/export'

test('editing between pages keeps the export at its original revision', async () => {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  const card = graph.createNode('FRAME', page.id, { width: 800, height: 450 })
  const text = graph.createNode('TEXT', card.id, { text: 'Before' })
  const bytes = Uint8Array.of(1, 2, 3)
  graph.images.set('poster', bytes)
  await exportView(graph, async (view) => {
    expect(view.getNode(text.id)).toBe(text)
    await Promise.resolve()
    graph.updateNode(text.id, { text: 'After' })
    graph.createNode('RECTANGLE', card.id)
    graph.images.clear()
    expect(view.getNode(text.id)?.text).toBe('Before')
    expect(view.getChildren(card.id)).toHaveLength(1)
    expect(view.images.get('poster')).toBe(bytes)
    expect(graph.getNode(text.id)?.text).toBe('After')
    expect(graph.getChildren(card.id)).toHaveLength(2)
  })
})

test('repeated photos share a single original across pages, including independent crops', async () => {
  const graph = new SceneGraph()
  const ck = await getCanvasKit()
  const bytes = encodeImage(ck, noiseImage(48, 32))
  const key = computeImageHash(bytes)
  graph.images.set(key, bytes)
  const pageId = graph.getPages()[0].id
  const pages = Array.from({ length: 16 }, (_, i) => {
    const card = graph.createNode('FRAME', pageId, { width: 800, height: 450, x: 1000 * i })
    graph.createNode('RECTANGLE', card.id, {
      width: 100 + i * 3,
      height: 55,
      x: 125,
      y: 66,
      fills: [{ ...imageFill(key), imageScaleMode: 'FILL' }]
    })
    return { pageId, nodeIds: [card.id] }
  })
  const pdf = expectDefined(await exportPDFDocument(graph, pages), 'PDF')
  expect(pdf.pages).toHaveLength(16)
  const text = new TextDecoder('latin1').decode(pdf.data)
  expect(text.match(/\/Subtype \/Image\b/g)).toHaveLength(1)
  const pptx = expectDefined(
    await renderNodesToPPTX(
      graph,
      pageId,
      pages.flatMap((p) => p.nodeIds)
    ),
    'PPTX'
  )
  const files = unzipSync(pptx)
  const photos = Object.keys(files).filter(
    (name) => name.startsWith('ppt/media/') && !name.endsWith('/')
  )
  expect(photos).toHaveLength(1)
  expect([...files[photos[0]]]).toEqual([...bytes])
  const crops = new Set<string>()
  for (let i = 1; i <= 16; i++) {
    const name = 'slide' + String(i) + '.xml'
    expect(strFromU8(files['ppt/slides/_rels/' + name + '.rels'])).toContain(
      '../' + photos[0].slice(4)
    )
    const photo = strFromU8(files['ppt/slides/' + name])
    crops.add(expectDefined(/<a:srcRect .*?\/>/.exec(photo)?.[0], 'crop'))
  }
  expect(crops.size).toBe(16)
})
