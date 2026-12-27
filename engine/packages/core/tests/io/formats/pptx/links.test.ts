import { expect, test } from 'bun:test'

import { compact } from 'es-toolkit'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

import { createDocumentGraph } from '@open-pencil/core'
import { renderNodesToPPTX } from '@open-pencil/core/io'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { parseFigBuffer } from '@open-pencil/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import type { SceneGraph } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import {
  createSlide,
  readLayerLink,
  slideRows,
  withLayerLink
} from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

import { readPPTXDocument } from '#core/io/formats/pptx/import'

const url = 'https://example.org/?name=Tokyo&year=2026'
const slides = (graph: SceneGraph) => slideRows(graph, graph.getPages()[0].id).flat()
const named = (graph: SceneGraph, name: string) =>
  expectDefined([...graph.nodes.values()].find((n) => n.name === name))
function sample() {
  const graph = createDocumentGraph('slides', 'light')
  const [first] = slides(graph)
  const row = expectDefined(first.parentId)
  const second = createSlide(graph, row)
  const end = createSlide(graph, row)
  const box = graph.createNode('RECTANGLE', end.id, {
    name: 'Return',
    width: 30,
    height: 30,
    fills: [colorToFill('#171717')],
    pluginData: withLayerLink(end, { type: 'NODE', value: first.id })
  })
  graph.createNode('ELLIPSE', first.id, {
    name: 'Jump',
    width: 80,
    height: 80,
    fills: [colorToFill('#ff5c16')],
    pluginData: withLayerLink(first, { type: 'NODE', value: end.id })
  })
  graph.createNode('RECTANGLE', second.id, {
    name: 'Homepage',
    width: 160,
    height: 80,
    fills: [colorToFill('#ff5c16')],
    pluginData: withLayerLink(second, { type: 'URL', value: url })
  })
  graph.createNode('TEXT', first.id, {
    name: 'Navigation',
    x: 200,
    y: 200,
    width: 600,
    height: 100,
    fontFamily: 'Inter',
    text: 'Web next end',
    styleRuns: [
      { start: 0, length: 3, style: { hyperlink: { type: 'URL', value: url } } },
      { start: 4, length: 4, style: { hyperlink: { type: 'NODE', value: second.id } } },
      { start: 9, length: 3, style: { hyperlink: { type: 'NODE', value: box.id } } }
    ]
  })
  return graph
}
async function write(graph: SceneGraph, limit = 3) {
  return expectDefined(
    await renderNodesToPPTX(
      graph,
      graph.getPages()[0].id,
      slides(graph)
        .slice(0, limit)
        .map((n) => n.id)
    )
  )
}
function inspect(graph: SceneGraph) {
  const [first, middle, end] = slides(graph)
  expect(readLayerLink(named(graph, 'Jump'))).toEqual({ type: 'NODE', value: end.id })
  expect(readLayerLink(named(graph, 'Return'))).toEqual({ type: 'NODE', value: first.id })
  expect(readLayerLink(named(graph, 'Homepage'))).toEqual({ type: 'URL', value: url })
  const links = compact(named(graph, 'Navigation').styleRuns.map((r) => r.style.hyperlink))
  expect(links).toEqual([
    { type: 'URL', value: url },
    { type: 'NODE', value: middle.id },
    { type: 'NODE', value: end.id }
  ])
}

test('editable text runs and native shape links survive PPTX → deck → PPTX', async () => {
  await initCodec()
  const graph = sample()
  const data = await write(graph)
  const archive = unzipSync(data)
  expect(strFromU8(archive['ppt/slides/_rels/slide1.xml.rels'])).toContain('Target="slide3.xml"')
  const imported = readPPTXDocument({ data })
  inspect(imported)
  const restored = await parseFigFile((await exportFigFile(imported)).slice().buffer)
  inspect(restored)
  inspect(readPPTXDocument({ data: await write(restored) }))
})

test('links to omitted slides are dropped, local public URLs remain', async () => {
  const graph = readPPTXDocument({ data: await write(sample(), 1) })
  expect(readLayerLink(named(graph, 'Jump'))).toBeNull()
  expect(compact(named(graph, 'Navigation').styleRuns.map((r) => r.style.hyperlink))).toEqual([
    { type: 'URL', value: url }
  ])
})

test('relative jump actions and reordered slide part paths resolve by presentation order', async () => {
  const files = unzipSync(await write(sample()))
  const name = 'ppt/slides/slide1.xml'
  files[name] = strToU8(
    strFromU8(files[name]).replace(
      'ppaction://hlinksldjump',
      'ppaction://hlinkshowjump?jump=nextslide'
    )
  )
  const imported = readPPTXDocument({ data: zipSync(files) })
  expect(readLayerLink(named(imported, 'Jump'))).toEqual({
    type: 'NODE',
    value: slides(imported)[1].id
  })
})

test('whole-layer deck links encode as native click actions and can be removed after reopening', async () => {
  await initCodec()
  const graph = sample()
  const deck = await exportFigFile(graph)
  const records = parseFigBuffer(deck.slice().buffer).nodeChanges
  const jump = expectDefined(records.find((n) => n.name === 'Jump'))
  const last = records.findLast((n) => n.type === 'SLIDE')
  expect(jump.prototypeInteractions).toMatchObject([
    {
      event: { interactionType: 'ON_CLICK' },
      actions: [{ connectionType: 'INTERNAL_NODE', transitionNodeID: last?.guid }]
    }
  ])
  expect(records.find((n) => n.name === 'Homepage')?.prototypeInteractions).toMatchObject([
    { actions: [{ connectionType: 'URL', connectionURL: url }] }
  ])
  const layer = named(graph, 'Jump')
  expect(readLayerLink(layer)?.value).toBe(slides(graph)[2].id)
  const doc = await parseFigFile(deck.slice().buffer)
  const nav = named(doc, 'Jump')
  doc.updateNode(nav.id, { pluginData: withLayerLink(nav, null) })
  const saved = await exportFigFile(doc)
  const after = parseFigBuffer(saved.slice().buffer).nodeChanges
  expect(after.find((n) => n.name === 'Jump')?.prototypeInteractions).toBeUndefined()
  expect(readLayerLink(named(await parseFigFile(saved.slice().buffer), 'Jump'))).toBeNull()
})
