import { expect, test } from 'bun:test'

import { strFromU8, unzipSync } from 'fflate'

import { readLayerLink, slideRows, withLayerLink } from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createDocumentGraph } from '#core/editor/document-settings'
import { renderNodesToPPTX } from '#core/io/formats/pptx/export'
import { readPPTXDocument } from '#core/io/formats/pptx/import'
import { presetOutline } from '#core/io/formats/pptx/import/presets'
import { editableVector } from '#core/io/formats/pptx/vector'

import { solidFill, solidStroke } from './export/helpers'

test('rotated, linked groups preserve native cubic outlines, holes and simple parametric shapes', async () => {
  const graph = createDocumentGraph('slides', 'light')
  const page = graph.getPages()[0]
  const [slide] = slideRows(graph, page.id).flat()
  const group = graph.createNode('FRAME', slide.id, {
    name: 'Portfolio',
    x: 40,
    y: 70,
    width: 760,
    height: 220,
    fills: [],
    clipsContent: false,
    rotation: -5
  })
  const link = { type: 'URL' as const, value: 'https://example.org/quarter' }
  graph.updateNode(group.id, { pluginData: withLayerLink(group, link) })
  const common = {
    y: 40,
    width: 120,
    height: 90,
    fills: [solidFill(1, 0, 0)],
    strokes: [solidStroke(0, 0, 0, 1)]
  }
  const ring = expectDefined(presetOutline(null, 'donut', 120, 90))
  graph.createNode('VECTOR', group.id, {
    ...common,
    x: 10,
    name: 'DONUT',
    vectorNetwork: ring,
    opacity: 0.6
  })
  graph.createNode('STAR', group.id, { ...common, x: 170, name: 'Star', pointCount: 5 })
  graph.createNode('POLYGON', group.id, { ...common, x: 330, name: 'Hexagon', pointCount: 6 })
  graph.createNode('ELLIPSE', group.id, {
    ...common,
    x: 490,
    name: 'Half ring',
    arcData: { startingAngle: 0, endingAngle: Math.PI, innerRadius: 0.5 }
  })
  const data = expectDefined(await renderNodesToPPTX(graph, page.id, [slide.id]))
  const parts = unzipSync(data)
  const source = strFromU8(parts['ppt/slides/slide1.xml'])
  expect(source.match(/<a:custGeom>/g)).toHaveLength(4)
  expect(source.match(/<p:grpSp>/g)).toHaveLength(1)
  expect(source).not.toContain('<p:pic>')
  expect(source).toContain('<a:cubicBezTo>')
  const loaded = readPPTXDocument({ data })
  const [root] = slideRows(loaded, loaded.getPages()[0].id).flat()
  const frame = expectDefined(loaded.getChildren(root.id).find((n) => n.name === 'Portfolio'))
  expect(readLayerLink(frame)).toEqual(link)
  const [donut, star, hex, arc] = loaded.getChildren(frame.id)
  expect(donut.vectorNetwork?.regions[0].loops).toHaveLength(2)
  expect(donut.vectorNetwork?.vertices).toHaveLength(8)
  expect(donut.vectorNetwork?.segments[0].tangentStart.x).toBeCloseTo(33.137)
  expect(donut.rotation).toBeCloseTo(-5)
  expect(donut.fills[0].opacity * donut.fills[0].color.a).toBeCloseTo(0.6)
  expect(star.vectorNetwork?.vertices).toHaveLength(10)
  expect(hex.vectorNetwork?.vertices).toHaveLength(6)
  expect(arc.vectorNetwork?.vertices).toHaveLength(6)
})

test('multi-paint vector regions and malformed control points keep the bitmap fallback', () => {
  const graph = createDocumentGraph('slides', 'light')
  const network = expectDefined(presetOutline(null, 'heart', 120, 120))
  const node = graph.createNode('VECTOR', graph.getPages()[0].id, {
    width: 120,
    height: 120,
    vectorNetwork: network
  })
  expect(editableVector(node)).toBe(true)
  const painted = {
    ...network,
    regions: network.regions.map((r) => ({ ...r, fills: [solidFill(1, 0, 0)] }))
  }
  expect(editableVector({ ...node, vectorNetwork: painted })).toBe(false)
  const bad = { ...network, vertices: [{ x: 0, y: Number.NaN }] }
  expect(editableVector({ ...node, vectorNetwork: bad })).toBe(false)
})
