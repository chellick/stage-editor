import { expect, test } from 'bun:test'

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

import {
  createMeshPaint,
  defaultMeshGradient,
  meshOfPaint,
  withMeshPaints
} from '@open-pencil/scene-graph/mesh'
import { slideRows } from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createDocumentGraph } from '#core/editor/document-settings'
import { renderNodesToPPTX } from '#core/io/formats/pptx/export'
import { readPPTXDocument } from '#core/io/formats/pptx/import'
import { createVectorFrameChildren, svgToVectorPaths } from '#core/vector'

import { TINY_PNG } from './export/helpers'

function slide() {
  const graph = createDocumentGraph('slides', 'light')
  const page = graph.getPages()[0]
  const [root] = slideRows(graph, page.id).flat()
  return { graph, page, root }
}
function open(data: Uint8Array) {
  const graph = readPPTXDocument({ data })
  const [root] = slideRows(graph, graph.getPages()[0].id).flat()
  return { graph, all: graph.getChildren(root.id) }
}

test('a fresh mesh is drawn for Office without updating the source and still editable on return', async () => {
  const { graph, page, root } = slide()
  const mesh = defaultMeshGradient()
  const { mesh: entry, paint } = createMeshPaint(mesh)
  const node = graph.createNode('RECTANGLE', root.id, {
    name: 'Aurora',
    x: 10,
    y: 15,
    width: 308,
    height: 172,
    fills: [paint],
    pluginData: withMeshPaints({ pluginData: [] }, [paint], [entry])
  })
  const data = expectDefined(await renderNodesToPPTX(graph, page.id, [root.id]))
  expect(graph.images.has(entry.image)).toBe(false)
  expect(meshOfPaint(node, paint)?.frame).toBeUndefined()
  const parts = unzipSync(data)
  const shape = strFromU8(parts['ppt/slides/slide1.xml'])
  expect(shape).toContain('<p:pic>')
  expect(shape).toContain('meshImage=')
  const [back] = open(data).all
  expect(meshOfPaint(back, back.fills[0])?.mesh).toEqual(mesh)
  const media = expectDefined(
    Object.keys(parts).find((name) => name.startsWith('ppt/media/') && parts[name].length > 200)
  )
  // Ignore corrupted extension data and a stale extension on a picture replaced by Office.
  const revised = zipSync({
    ...parts,
    'ppt/slides/slide1.xml': strToU8(shape.replace(/ mesh="[^"]+"/, ' mesh="bad"'))
  })
  const [invalid] = open(revised).all
  expect(meshOfPaint(invalid, invalid.fills[0])).toBeNull()
  const [replaced] = open(zipSync({ ...parts, [media]: TINY_PNG })).all
  expect(meshOfPaint(replaced, replaced.fills[0])).toBeNull()
  expect(replaced.fills[0].type).toBe('IMAGE')
})

test('a many-loop ink layer remains one native freeform with its own quiet-zone background', async () => {
  const { graph, page, root } = slide()
  const frame = graph.createNode('FRAME', root.id, {
    name: 'Matrix',
    x: 50,
    y: 80,
    width: 360,
    height: 360,
    clipsContent: true,
    fills: []
  })
  const cells = Array.from(
    { length: 64 },
    (_, i) => 'M' + (4 + (i % 8) * 3) + ' ' + (4 + Math.floor(i / 8) * 3) + 'h2v1h-2Z'
  ).join('')
  const paths = expectDefined(
    svgToVectorPaths(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><path fill="#fff" d="M0 0h32v32h-32Z"/><path fill="#123" d="' +
        cells +
        '"/></svg>',
      { width: 360, height: 360 }
    )
  )
  createVectorFrameChildren(graph, frame.id, paths, {
    x: 50,
    y: 80,
    width: 360,
    height: 360,
    offsetX: 0,
    offsetY: 0
  })
  const data = expectDefined(await renderNodesToPPTX(graph, page.id, [root.id]))
  const xml = strFromU8(unzipSync(data)['ppt/slides/slide1.xml'])
  expect(xml.match(/<a:custGeom>/g)).toHaveLength(2)
  expect(xml.match(/<a:moveTo>/g)).toHaveLength(65)
  expect(xml).not.toContain('<p:pic>')
  const loaded = open(data)
  const [paper, ink] = loaded.graph.getChildren(loaded.all[0].id)
  expect(ink.vectorNetwork?.regions[0].loops).toHaveLength(64)
  expect(paper.width).toBeCloseTo(360)
  expect(ink.x).toBeCloseTo(45)
})

test('a pattern stays inside the frame and leaves its text sibling editable', async () => {
  const { graph, page, root } = slide()
  const width = 400,
    height = 190
  const frame = graph.createNode('FRAME', root.id, {
    name: 'Tiles',
    x: 70,
    y: 90,
    width,
    height,
    clipsContent: true,
    fills: []
  })
  const cells = Array.from(
    { length: 40 },
    (_, i) => 'M' + (i % 8) * 50 + ' ' + Math.floor(i / 8) * 50 + 'h50v50h-50Z'
  ).join('')
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="190"><path fill="#234" d="' +
    cells +
    '"/><path fill="none" stroke="#E24" stroke-width="8" d="M-50 210L230 -70 M200 200Q300 80 450 20"/></svg>'
  const paths = expectDefined(svgToVectorPaths(svg, { width, height }))
  createVectorFrameChildren(graph, frame.id, paths, {
    x: 70,
    y: 90,
    width,
    height,
    offsetX: 0,
    offsetY: 0
  })
  graph.createNode('TEXT', root.id, {
    text: 'Visible title',
    fontSize: 42,
    x: 50,
    y: 460,
    width: 390,
    height: 55
  })
  const data = expectDefined(await renderNodesToPPTX(graph, page.id, [root.id]))
  const xml = strFromU8(unzipSync(data)['ppt/slides/slide1.xml'])
  expect(xml.match(/<a:custGeom>/g)).toHaveLength(2)
  expect(xml).toContain('Visible title')
  expect(xml).not.toContain('<p:pic>')
  const loaded = open(data)
  const [tiles, stroke] = loaded.graph.getChildren(loaded.all[0].id)
  expect(tiles.vectorNetwork?.regions[0].loops).toHaveLength(32)
  for (const shape of [tiles, stroke]) {
    const vertices = expectDefined(shape.vectorNetwork?.vertices)
    expect(
      vertices.every(
        (v) => v.x >= -0.01 && v.y >= -0.01 && v.x <= width + 0.01 && v.y <= height + 0.01
      )
    ).toBe(true)
  }
})
