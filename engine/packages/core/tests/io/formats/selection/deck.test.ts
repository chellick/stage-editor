import { describe, expect, test } from 'bun:test'

import { bytesToHex } from '@noble/hashes/utils.js'
import { compact } from 'es-toolkit'
import { strFromU8, unzipSync } from 'fflate'

import { createDocumentGraph } from '@open-pencil/core'
import {
  BUILTIN_IO_FORMATS,
  IORegistry,
  renderNodesToPPTX,
  type ExportRequest,
  type PPTXExportOptions
} from '@open-pencil/core/io'
import type { SceneGraph } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { computeImageHash, videoAssetKey } from '@open-pencil/scene-graph/images'
import {
  createSlide,
  createSlideGrid,
  createSlideRow,
  defaultSlideSettings,
  defaultSlideMedia,
  defaultSlideTransition,
  NOTE_MARK,
  notesFromParagraphs,
  readLayerLink,
  readSlideMedia,
  slideRows,
  withLayerLink,
  withSlideMedia
} from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'
import { readFixtureBytes } from '@open-pencil/test-support/paths'

import { planExportPDFPages } from '#core/io/formats/pdf/plan'
import { readPPTXDocument } from '#core/io/formats/pptx/import'
import { resolveExportSlides } from '#core/io/targets'

import { TINY_PNG } from '../pptx/export/helpers'

const registry = new IORegistry(BUILTIN_IO_FORMATS)
const url = 'https://example.org/help?topic=quiz(4)&page=1'
const privateURL = 'https://example.org/omitted-content'
const slides = (graph: SceneGraph) => slideRows(graph, graph.getPages()[0].id).flat()
const named = (graph: SceneGraph, name: string) =>
  expectDefined([...graph.nodes.values()].find((n) => n.name === name))
const rich = notesFromParagraphs([
  {
    kind: 'bullet',
    depth: 0,
    runs: [{ text: 'PRIVATE-REHEARSAL', format: NOTE_MARK.bold | NOTE_MARK.highlight }]
  }
])
const layer = (value: string) => ({ type: 'NODE' as const, value })
const web = (value: string) => ({ type: 'URL' as const, value })
function deck() {
  const graph = createDocumentGraph('slides', 'light')
  const pageId = graph.getPages()[0].id
  const [a] = slides(graph)
  const row = expectDefined(a.parentId)
  const b = createSlide(graph, row),
    c = createSlide(graph, row)
  graph.updateNode(a.id, {
    name: 'Start',
    width: 960,
    height: 540,
    slide: { ...defaultSlideSettings(), ...rich }
  })
  graph.updateNode(b.id, {
    name: 'Skipped',
    width: 640,
    height: 360,
    slide: { ...defaultSlideSettings(), skipped: true, notes: 'PRIVATE-SKIPPED' }
  })
  graph.updateNode(c.id, {
    name: 'Last',
    width: 800,
    height: 450,
    slide: {
      ...defaultSlideSettings(),
      notes: 'PRIVATE-LAST',
      transition: { ...defaultSlideTransition(), duration: 0.44 }
    }
  })
  const box = { width: 40, height: 30, x: 100, y: 50, fills: [colorToFill('#3561df')] }
  const end = graph.createNode('RECTANGLE', c.id, {
    ...box,
    name: 'Back',
    pluginData: withLayerLink(c, layer(a.id))
  })
  graph.createNode('RECTANGLE', a.id, {
    ...box,
    name: 'Next',
    pluginData: withLayerLink(a, layer(end.id))
  })
  graph.createNode('RECTANGLE', a.id, {
    ...box,
    name: 'To skipped',
    x: 200,
    pluginData: withLayerLink(a, layer(b.id))
  })
  graph.createNode('RECTANGLE', b.id, {
    ...box,
    name: 'OMITTED BOX',
    pluginData: withLayerLink(b, web(privateURL))
  })
  graph.createNode('TEXT', a.id, {
    name: 'Browse',
    text: 'Web last skipped',
    x: 80,
    y: 200,
    width: 620,
    height: 80,
    fontFamily: 'Inter',
    fontSize: 24,
    styleRuns: [
      { start: 0, length: 3, style: { hyperlink: web(url) } },
      { start: 4, length: 4, style: { hyperlink: layer(c.id) } },
      { start: 9, length: 7, style: { hyperlink: layer(b.id) } }
    ]
  })
  const request: ExportRequest = { graph, target: { scope: 'page', pageId } }
  return { graph, request, a, b, c, pageId }
}
async function render(request: ExportRequest, format: 'pdf' | 'pptx', options?: PPTXExportOptions) {
  const { data } = await registry.exportContent(format, request, options)
  if (typeof data === 'string') throw new Error('Expected binary')
  return data
}
const raw = (data: Uint8Array) => new TextDecoder('latin1').decode(data)
const hexURL = (value: string) => bytesToHex(new TextEncoder().encode(value))
function described(graph: SceneGraph) {
  return slides(graph).map((node) => node.slide?.notes)
}
describe('Deck export range', () => {
  test('honors row-independent order, keeps explicitly picked hidden slides and preserves defaults', () => {
    const { request, graph, a, b, c } = deck()
    const row = createSlideRow(
      graph,
      expectDefined(graph.getNode(expectDefined(a.parentId))?.parentId)
    )
    const d = createSlide(graph, row.id)
    const ids = Object.freeze([d.id, b.id, a.id])
    expect(resolveExportSlides(request, ids)?.map((e) => e.slide.id)).toEqual([...ids])
    expect(planExportPDFPages(request, ids)?.map((e) => e.nodeIds[0])).toEqual([...ids])
    expect(planExportPDFPages(request)?.map((e) => e.nodeIds[0])).toEqual([a.id, c.id, d.id])
    expect(resolveExportSlides(request)?.map((e) => e.slide.id)).toEqual([a.id, b.id, c.id, d.id])
    expect(slides(graph).map((node) => node.id)).toEqual([a.id, b.id, c.id, d.id])
  })
  test('never falls back to the full page for an empty list, foreign page, duplicate, stale id or layer id', async () => {
    const { request, graph, a, c } = deck()
    const page = graph.addPage('Elsewhere')
    const grid = createSlideGrid(graph, page.id)
    const row = createSlideRow(graph, grid.id)
    const foreign = createSlide(graph, row.id)
    for (const format of ['pdf', 'pptx'] as const) {
      for (const slideIds of [
        [],
        [a.id, foreign.id],
        [a.id, a.id],
        ['missing'],
        [named(graph, 'Next').id]
      ]) {
        await expect(render(request, format, { slideIds })).rejects.toThrow('slide')
      }
      const limited = { ...request, target: { scope: 'selection' as const, nodeIds: [a.id] } }
      await expect(render(limited, format, { slideIds: [c.id] })).rejects.toThrow('slide')
    }
  })
  test('the PDF contains only requested pages with correct destination objects and glyph links', async () => {
    const { request, graph, a, c } = deck()
    const original = structuredClone(graph.nodes)
    const data = await render(request, 'pdf', { slideIds: [c.id, a.id] })
    const body = raw(data)
    const first = expectDefined(/\/Kids \[(\d+) 0 R (\d+) 0 R\]/.exec(body))
    expect(body).toContain('/Count 2')
    expect(body).toContain('/MediaBox [0 0 800 450]')
    expect(body).not.toContain('/MediaBox [0 0 640 360]')
    expect(body).toContain(
      '/Rect [100 370 140 400] /Border [0 0 0] /Dest [' + first[2] + ' 0 R /Fit]'
    )
    expect(body).toContain(
      '/Rect [100 460 140 490] /Border [0 0 0] /Dest [' + first[1] + ' 0 R /Fit]'
    )
    expect(body.match(/\/Subtype \/Link/g)).toHaveLength(4)
    expect(body).toContain('/URI <' + hexURL(url) + '>')
    expect(body).not.toContain(hexURL(privateURL))
    expect(body).not.toContain('PRIVATE-')
    expect(graph.nodes).toEqual(original)
  })
  test('URL rectangles clip to visible parent, invalid protocols, invisible and out-of-scope targets vanish', async () => {
    const { graph, request, c } = deck()
    const frame = graph.createNode('FRAME', c.id, {
      x: 10,
      y: 15,
      width: 50,
      height: 35,
      clipsContent: true
    })
    for (const [name, target] of [
      ['Visible', url],
      ['Hidden', privateURL],
      ['Unsafe', 'data:text/plain,not-a-link'],
      ['Local', 'file:///unavailable']
    ] as const) {
      graph.createNode('RECTANGLE', frame.id, {
        name,
        x: 30,
        y: 20,
        width: 50,
        height: 50,
        visible: name !== 'Hidden',
        pluginData: withLayerLink(frame, web(target)),
        fills: [colorToFill('#234567')]
      })
    }
    const data = raw(await render(request, 'pdf', { slideIds: [c.id] }))
    expect(data.match(/\/Subtype \/Link/g)).toHaveLength(1)
    expect(data).toContain('/Rect [40 400 60 415]')
    expect(data).not.toContain('/Dest [')
  })
  test('ordered PPTX keeps all included notes with formatting and remaps links, omitting excluded metadata', async () => {
    const { request, graph, a, c } = deck()
    const old = structuredClone(graph.nodes)
    const bytes = await render(request, 'pptx', { slideIds: [c.id, a.id] })
    const archive = unzipSync(bytes)
    expect(strFromU8(archive['ppt/slides/_rels/slide2.xml.rels'])).toContain('Target="slide1.xml"')
    expect(strFromU8(archive['ppt/slides/_rels/slide1.xml.rels'])).toContain('Target="slide2.xml"')
    for (const entry of Object.values(archive)) {
      const content = raw(entry)
      expect(content).not.toMatch(/PRIVATE-SKIPPED|OMITTED BOX|omitted-content/)
    }
    const imported = readPPTXDocument({ data: bytes })
    const [last, first] = slides(imported)
    expect(described(imported)).toEqual(['PRIVATE-LAST', rich.notes])
    expect(first.slide).toMatchObject(rich)
    expect(readLayerLink(named(imported, 'Next'))).toEqual(layer(last.id))
    expect(readLayerLink(named(imported, 'Back'))).toEqual(layer(first.id))
    expect(readLayerLink(named(imported, 'To skipped'))).toBeNull()
    const links = compact(named(imported, 'Browse').styleRuns.map((run) => run.style.hyperlink))
    expect(links).toEqual([web(url), layer(last.id)])
    expect(graph.nodes).toEqual(old)
  })
  test('notes opt-out removes plain and formatted notes, master and notes links without deleting the skip flag', async () => {
    const { request, a, b } = deck()
    const data = await render(request, 'pptx', { slideIds: [b.id, a.id], includeNotes: false })
    const archive = unzipSync(data)
    expect(Object.keys(archive).some((name) => name.startsWith('ppt/notes'))).toBe(false)
    const xml = Object.values(archive).map(raw).join('\n')
    expect(xml).not.toMatch(/PRIVATE-|notesMaster|notesSlide/)
    expect(xml).toContain('<Notes>0</Notes>')
    const imported = readPPTXDocument({ data })
    expect(described(imported)).toEqual(['', ''])
    expect(slides(imported).map((slide) => slide.slide?.skipped)).toEqual([true, false])
    expect(slides(imported).every((slide) => !slide.slide?.notesFormat)).toBe(true)
    expect(a.slide?.notes).toEqual(rich.notes)
  })
  test('a direct PowerPoint writer also limits its selection and keeps just the included video', async () => {
    const { graph, a, b, c, pageId } = deck()
    const video = readFixtureBytes('media/red-blue.webm')
    const imageHash = computeImageHash(TINY_PNG),
      hash = computeImageHash(video)
    graph.images.set(imageHash, TINY_PNG)
    graph.images.set(videoAssetKey(hash), video)
    const media = { ...defaultSlideMedia(hash), mime: 'video/webm', duration: 3, end: 2.5 }
    graph.updateNode(b.id, {
      fills: [{ ...b.fills[0], type: 'VIDEO', videoHash: hash, imageHash, imageScaleMode: 'FILL' }],
      pluginData: withSlideMedia(b, media)
    })
    const selection = [a.id, b.id, c.id]
    const output = async (slideIds: string[]) =>
      expectDefined(
        await renderNodesToPPTX(graph, pageId, selection, { slideIds, includeNotes: false })
      )
    const present = await output([b.id, a.id])
    expect(Object.keys(unzipSync(present)).filter((name) => name.endsWith('.webm'))).toHaveLength(1)
    expect(readSlideMedia(slides(readPPTXDocument({ data: present }))[0])?.end).toBeCloseTo(2.5)
    const absent = await output([c.id, a.id])
    expect(Object.keys(unzipSync(absent)).some((name) => name.endsWith('.webm'))).toBe(false)
    expect(graph.images.get(videoAssetKey(hash))).toBe(video)
  })
  test('default exports retain original order and automatic hidden-slide policy', async () => {
    const { request } = deck()
    const pdf = raw(await render(request, 'pdf'))
    expect(pdf).toContain('/Count 2')
    const pptx = readPPTXDocument({ data: await render(request, 'pptx') })
    expect(described(pptx)).toEqual([rich.notes, 'PRIVATE-SKIPPED', 'PRIVATE-LAST'])
  })
})

test('export snapshots the selected order, colors and privacy choice before asynchronous work', async () => {
  const { graph, request, a, c } = deck()
  graph.documentColorSpace = 'display-p3'
  const initial = structuredClone(graph.nodes)
  const options = { slideIds: [c.id, a.id], includeNotes: false }
  const files = Promise.all([render(request, 'pptx', options), render(request, 'pdf', options)])
  options.slideIds.reverse()
  options.includeNotes = true
  const [pptx, pdf] = await files
  const imported = readPPTXDocument({ data: pptx })
  expect(described(imported)).toEqual(['', ''])
  const [first, second] = slides(imported)
  expect(named(imported, 'Next').parentId).toBe(second.id)
  expect(readLayerLink(named(imported, 'Next'))).toEqual(layer(first.id))
  expect(raw(pdf)).toContain('/MediaBox [0 0 800 450]')
  expect(graph.documentColorSpace).toBe('display-p3')
  expect(graph.nodes).toEqual(initial)
})

test('links across a multi-level PDF page tree target real object references after reordering', async () => {
  const graph = createDocumentGraph('slides', 'light')
  const pageId = graph.getPages()[0].id
  const [a] = slides(graph)
  const row = expectDefined(a.parentId)
  const roots = [a, ...Array.from({ length: 95 }, () => createSlide(graph, row))].reverse()
  for (const [index, root] of roots.entries()) {
    graph.createNode('RECTANGLE', root.id, {
      x: 5,
      y: 5,
      width: 64,
      height: 45,
      fills: [colorToFill('#3366cc')],
      pluginData: withLayerLink(root, layer(roots[(index + 1) % roots.length].id))
    })
  }
  const pdf = raw(
    await render({ graph, target: { scope: 'page', pageId } }, 'pdf', {
      slideIds: roots.map((root) => root.id)
    })
  )
  expect(pdf.match(/\/Subtype \/Link/g)).toHaveLength(96)
  const destinations = [...pdf.matchAll(/\/Dest \[(\d+) 0 R \/Fit\]/g)].map((match) => match[1])
  const updated = [
    ...pdf.slice(pdf.indexOf('%%EOF')).matchAll(/(\d+) 0 obj\s*<<\/Type \/Page\b/g)
  ].map((match) => match[1])
  expect(updated.length).toBe(96)
  expect(destinations).toEqual([...updated.slice(1), updated[0]])
  const xref = Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(pdf)?.[1])
  expect(pdf.slice(xref, xref + 4)).toBe('xref')
  for (const match of pdf.slice(xref).matchAll(/^(\d{10}) 00000 n/gm)) {
    expect(pdf.slice(Number(match[1]), Number(match[1]) + 18)).toMatch(/^\d+ 0 obj/)
  }
})
