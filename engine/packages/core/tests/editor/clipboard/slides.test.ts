import { afterEach, beforeAll, expect, test } from 'bun:test'

import { createEditor, createDocumentGraph, type Editor } from '@open-pencil/core'
import { encodeFigmaClipboard, parseFigmaClipboard } from '@open-pencil/fig/clipboard'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import type { SceneNode } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { computeImageHash, videoAssetKey } from '@open-pencil/scene-graph/images'
import { createDefaultSourceMetadata } from '@open-pencil/scene-graph/node-defaults'
import {
  internalCanvas,
  newSharedStyleId,
  sharedStyleLayers
} from '@open-pencil/scene-graph/shared-styles'
import {
  createSlide,
  slideRows,
  withLayerLink,
  readLayerLink,
  defaultLayerAnimation,
  defaultSlideTransition,
  defaultSlideMedia,
  withSlideMedia,
  readSlideMedia,
  slideThemeDependencies
} from '@open-pencil/scene-graph/slides'
import { missingLayerAssets } from '@open-pencil/scene-graph/transfer'
import { expectDefined } from '@open-pencil/test-support/assert'

beforeAll(initCodec)
const editors: Editor[] = []
afterEach(() => {
  for (const editor of editors.splice(0)) editor.dispose()
})

function deck() {
  const editor = createEditor()
  editors.push(editor)
  editor.replaceGraph(createDocumentGraph('slides', 'light'))
  const graph = editor.graph
  const page = graph.getPages()[0]
  const slides = () => slideRows(graph, page.id).flat()
  const slide = slides()[0]
  editor.focusSlide(slide.id)
  return { editor, graph, page, slide, slides }
}

function meta(key: string, value: unknown) {
  return { pluginId: 'stage-slides', key, value: JSON.stringify(value) }
}

function pair() {
  const { editor, graph, slide, ...state } = deck()
  const next = createSlide(graph, expectDefined(slide.parentId))
  graph.updateNode(slide.id, {
    slide: {
      skipped: false,
      notes: 'Начало',
      transition: { ...defaultSlideTransition(), style: 'PUSH_FROM_RIGHT' }
    }
  })
  graph.updateNode(next.id, { slide: { skipped: true, notes: 'End', transition: null } })
  const group = graph.createNode('FRAME', slide.id, {
    name: 'Group',
    x: 10,
    y: 15,
    width: 280,
    height: 120,
    clipsContent: true
  })
  const child = graph.createNode('RECTANGLE', group.id, {
    x: 61,
    y: 45,
    width: 100,
    height: 40,
    name: 'Go',
    fills: [colorToFill('#ff5c16')]
  })
  graph.updateNode(child.id, {
    pluginData: [
      ...withLayerLink(child, { type: 'NODE', value: next.id }),
      meta('live-v1', { kind: 'prototype', choices: [next.id], question: next.id })
    ],
    animation: defaultLayerAnimation(0)
  })
  const text = graph.createNode('TEXT', next.id, {
    x: 70,
    y: 54,
    width: 120,
    height: 50,
    name: 'Back',
    text: 'return',
    styleRuns: [{ start: 0, length: 6, style: { hyperlink: { type: 'NODE', value: slide.id } } }],
    pluginData: [meta('live-v1', { kind: 'poll', choices: [slide.id], question: slide.id })]
  })
  editor.select([next.id, child.id, slide.id])
  return { editor, graph, slide, next, group, child, text, ...state }
}

function checkLinks(
  target: ReturnType<typeof deck>,
  first: SceneNode,
  second: SceneNode,
  source: ReturnType<typeof pair>
) {
  const group = target.graph.getChildren(first.id)[0]
  expect(group).toMatchObject({ name: 'Group', x: 10, y: 15, width: 280, clipsContent: true })
  const child = target.graph.getChildren(group.id)[0]
  expect(child).toMatchObject({
    name: 'Go',
    x: 61,
    y: 45,
    animation: { style: 'SLIDE_FROM_LEFT', duration: 0.6 }
  })
  expect(readLayerLink(child)).toEqual({ type: 'NODE', value: second.id })
  expect(child.pluginData).toContainEqual(
    meta('live-v1', { kind: 'prototype', choices: [second.id], question: source.next.id })
  )
  const text = target.graph.getChildren(second.id)[0]
  expect(text.styleRuns[0].style.hyperlink).toEqual({ type: 'NODE', value: first.id })
  expect(text.pluginData).toContainEqual(
    meta('live-v1', { kind: 'poll', choices: [source.slide.id], question: source.slide.id })
  )
  expect(first.slide?.transition?.style).toEqual('PUSH_FROM_RIGHT')
  expect(second.slide?.skipped).toBe(true)
}

function palette(source: ReturnType<typeof deck>) {
  const { graph, slide } = source
  const style = newSharedStyleId()
  graph.preserveSourceMetadataDuring(() =>
    graph.createNode('TEXT', internalCanvas(graph).id, {
      name: 'Heading',
      fontSize: 102,
      sharedStyleType: 'TEXT',
      source: { ...createDefaultSourceMetadata(), id: style }
    })
  )
  graph.addCollection({
    id: 'brand',
    name: 'Brand',
    modes: [{ modeId: 'day', name: 'Day' }],
    defaultModeId: 'day',
    variableIds: []
  })
  graph.addVariable({
    id: 'red',
    name: 'Hot',
    type: 'COLOR',
    collectionId: 'brand',
    description: '',
    hiddenFromPublishing: false,
    valuesByMode: { day: { r: 1, g: 0, b: 0, a: 1 } }
  })
  graph.updateNode(slide.id, {
    pluginData: [
      meta('theme-v1', {
        id: 'story',
        collection: 'brand',
        revision: 4,
        library: 'opaque',
        paints: [{ ref: 'red', hex: '#FF0000', name: 'Hot' }],
        styles: [{ ref: style, name: 'Heading' }]
      })
    ]
  })
}

function video(source: ReturnType<typeof pair>, bytes: Uint8Array) {
  const hash = computeImageHash(bytes)
  source.graph.images.set(videoAssetKey(hash), bytes)
  for (const [index, page] of [source.slide, source.next].entries())
    source.graph.createNode('RECTANGLE', page.id, {
      name: 'Movie',
      width: 200,
      height: 160,
      fills: [{ ...colorToFill('#224422'), type: 'VIDEO', videoHash: hash }],
      pluginData: withSlideMedia(
        { pluginData: [] },
        { ...defaultSlideMedia(hash), duration: 4, start: index, end: 3, mime: 'video/mp4' }
      )
    })
  return videoAssetKey(hash)
}

for (const format of ['memory', 'figma']) {
  test(
    format +
      ' preserves ordered slides, styles, live navigation, internal links, animation, notes and shared media',
    async () => {
      const source = pair()
      palette(source)
      const bytes = new Uint8Array([0x45, 0x1f, 0x7d, 0xf3])
      const key = video(source, bytes)
      const payload = await source.editor.prepareCopy()
      const snapshot = expectDefined(payload.snapshot)
      expect(snapshot.nodes.map((n) => n.id)).toEqual([source.slide.id, source.next.id])
      expect(snapshot.images.get(key)).toBe(bytes)
      const decoded = expectDefined(await parseFigmaClipboard(payload.html))
      expect(decoded.nodes.filter((n) => n.type === 'SLIDE')).toHaveLength(2)
      expect(decoded.clips?.size).toBe(1)
      const target = deck()
      if (format === 'memory') await target.editor.pasteSnapshot(snapshot)
      else await target.editor.pasteFromHTML(payload.html)
      const [, a, b] = target.slides()
      expect(target.slides().map((s) => s.slide?.notes)).toEqual(['', 'Начало', 'End'])
      expect([...target.editor.state.selectedIds]).toEqual([a.id, b.id])
      expect(target.editor.state.focusedSlideId).toBe(a.id)
      checkLinks(target, a, b, source)
      const styleIds = [...sharedStyleLayers(target.graph).keys()]
      expect(styleIds).toHaveLength(1)
      expect(target.graph.variables.size).toBe(1)
      expect(slideThemeDependencies(a)).toEqual({
        collection: [...target.graph.variableCollections.keys()][0],
        variables: [...target.graph.variables.keys()],
        styles: styleIds
      })
      const theme = expectDefined(a.pluginData.find((row) => row.key === 'theme-v1'))
      expect(theme.value).toContain('"library":"opaque"')
      expect(theme.value).toContain('"revision":4')
      expect(target.graph.images.get(key)).toEqual(bytes)
      for (const [index, page] of [a, b].entries())
        expect(readSlideMedia(target.graph.getChildren(page.id)[1])).toMatchObject({
          duration: 4,
          start: index,
          end: 3
        })
      target.editor.undo.undo()
      expect(target.slides()).toHaveLength(1)
      expect(target.editor.state.focusedSlideId).toBe(target.slide.id)
      expect(target.graph.variables.size).toBe(0)
      target.editor.undo.redo()
      expect(target.slides().map((s) => s.id)).toEqual([target.slide.id, a.id, b.id])
      checkLinks(target, target.slides()[1], target.slides()[2], source)
    }
  )

  test(
    format +
      ' accepts a whole slide and a separate layer without nesting a slide or adding a layer to the filmstrip',
    async () => {
      const source = pair()
      source.editor.select([source.slide.id, source.text.id])
      const payload = await source.editor.prepareCopy()
      const target = deck()
      if (format === 'memory') await target.editor.pasteSnapshot(expectDefined(payload.snapshot))
      else await target.editor.pasteFromHTML(payload.html)
      expect(target.slides()).toHaveLength(2)
      expect(target.graph.getChildren(target.slide.id).map((n) => n.type)).toEqual(['TEXT'])
      expect(target.graph.getChildren(target.slides()[1].id).map((n) => n.type)).toEqual(['FRAME'])
      expect(target.graph.getChildren(target.slide.id)[0].styleRuns[0].style.hyperlink?.value).toBe(
        target.slides()[1].id
      )
      target.editor.undo.undo()
      expect(target.slides()).toHaveLength(1)
      expect(target.graph.getChildren(target.slide.id)).toHaveLength(0)
    }
  )
}

test('duplicate remaps links across the selected slides, leaving the original pair intact', () => {
  const source = pair()
  source.editor.duplicateSlides([source.next.id, source.slide.id])
  expect(source.slides()).toHaveLength(4)
  checkLinks(source, source.slides()[2], source.slides()[3], source)
  checkLinks(source, source.slide, source.next, source)
  source.editor.undo.undo()
  expect(source.slides()).toHaveLength(2)
})

test('a clipboard from outside Stage still imports the editable slide and marks a missing external clip', async () => {
  const source = pair()
  const key = video(source, new Uint8Array([1, 2, 3]))
  const decoded = expectDefined(await parseFigmaClipboard((await source.editor.prepareCopy()).html))
  const native = encodeFigmaClipboard(decoded.nodes, [], 12)
  const target = deck()
  let missing = 0
  target.editor.onEditorEvent('clipboard:images-missing', (info) => {
    expect(info.clips).toBe(1)
    missing = info.missing
  })
  await target.editor.pasteFromHTML(native)
  expect(target.slides()).toHaveLength(3)
  expect(target.graph.images.has(key)).toBe(false)
  expect(missingLayerAssets(target.graph, target.graph.getAllNodes())).toEqual({
    clips: [key],
    images: []
  })
  expect(missing).toBe(1)
  expect(readSlideMedia(target.graph.getChildren(target.slides()[1].id)[1])).toMatchObject({
    duration: 4
  })
})

test('a large clip stays shared through the in-app snapshot and does not enter the system HTML', async () => {
  const source = pair()
  const bytes = new Uint8Array(16 * 1024 * 1024 + 1)
  const key = video(source, bytes)
  const payload = await source.editor.prepareCopy()
  expect(payload.html.length).toBeLessThan(128000)
  expect((await parseFigmaClipboard(payload.html))?.clips).toBeUndefined()
  const target = deck()
  await target.editor.pasteSnapshot(expectDefined(payload.snapshot))
  expect(target.graph.images.get(key)).toBe(bytes)
})

test('native grid and section wrappers flatten into ordered slides on a fresh grid', async () => {
  const source = pair()
  const decoded = expectDefined(await parseFigmaClipboard((await source.editor.prepareCopy()).html))
  const canvas = expectDefined(
    decoded.nodes.find((n) => n.type === 'CANVAS' && !n.internalOnly)?.guid
  )
  const grid = { sessionID: 3, localID: 121 }
  const row = { sessionID: 3, localID: 122 }
  for (const node of decoded.nodes)
    if (node.type === 'SLIDE' && node.parentIndex) node.parentIndex.guid = row
  decoded.nodes.push(
    { type: 'SLIDE_GRID', guid: grid, parentIndex: { guid: canvas, position: '!' } },
    { type: 'SLIDE_ROW', guid: row, parentIndex: { guid: grid, position: '!' } }
  )
  const target = deck()
  target.editor.focusSlide(null)
  await target.editor.pasteFromHTML(encodeFigmaClipboard(decoded.nodes, decoded.blobs, 3))
  expect(target.editor.state.focusedSlideId).toBeNull()
  expect(target.slides()).toHaveLength(3)
  expect([...target.graph.getAllNodes()].filter((n) => n.type === 'SLIDE_GRID')).toHaveLength(1)
  expect([...target.graph.getAllNodes()].filter((n) => n.type === 'SLIDE_ROW')).toHaveLength(1)
  checkLinks(target, target.slides()[1], target.slides()[2], source)
})

test('row or grid copy is a selection of its slides, including empty slides', async () => {
  const source = pair()
  const row = expectDefined(source.slide.parentId)
  const grid = expectDefined(source.graph.getNode(row)?.parentId)
  const blank = createSlide(source.graph, row)
  for (const selection of [row, grid]) {
    source.editor.select([selection])
    const snapshot = expectDefined((await source.editor.prepareCopy()).snapshot)
    expect(snapshot.nodes.map((n) => n.id)).toEqual([source.slide.id, source.next.id, blank.id])
  }
})

test('a different clip cannot be substituted through a stale blob index', async () => {
  const source = pair()
  const bytes = new Uint8Array([34, 4, 0, 9])
  const key = video(source, bytes)
  const payload = await source.editor.prepareCopy()
  const decoded = expectDefined(await parseFigmaClipboard(payload.html))
  const index = expectDefined(decoded.meta.stageClips?.[0])
  const native = encodeFigmaClipboard(
    decoded.nodes,
    decoded.blobs.slice(0, index),
    decoded.meta.pasteID,
    'UNKNOWN',
    new Map([[key, new Uint8Array([23])]])
  )
  expect((await parseFigmaClipboard(native))?.clips).toBeUndefined()
})
