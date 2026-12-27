import { beforeAll, expect, test } from 'bun:test'

import { deflateSync } from 'fflate'

import { createDocumentGraph } from '@open-pencil/core'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { parseFigBuffer, writeFigArchive } from '@open-pencil/fig'
import { getCompiledSchema, getSchemaBytes, initCodec } from '@open-pencil/kiwi/fig/codec'
import type { SceneGraph } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import {
  createSlide,
  defaultSlideMedia,
  readSlideMedia,
  slideRows,
  withSlideMedia
} from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'
import { guid } from '@open-pencil/test-support/fig/guid'

beforeAll(async () => {
  await initCodec()
})
const hash = 'af'.repeat(20)
const pick = (graph: SceneGraph) =>
  expectDefined([...graph.nodes.values()].find((node) => node.name === 'Clip'))
const slides = (graph: SceneGraph) => slideRows(graph, graph.getPages()[0].id).flat()
const videoPlayback = {
  autoplay: true,
  mediaLoop: true,
  muted: false,
  showControls: false,
  startTimeMs: 240,
  endTimeMs: 2290,
  playbackRate: 1.75
}
const videoFillPlayback = {
  startTimeMs: 240,
  endTimeMs: 2290,
  sourceVideoDurationMs: 3010,
  volume: 0.625,
  mute: false
}
const media = {
  ...defaultSlideMedia(hash),
  duration: 3.01,
  start: 0.24,
  end: 2.29,
  autoplay: true,
  controls: false,
  loop: true,
  volume: 0.625,
  rate: 1.75
}

function original() {
  const data = getCompiledSchema().encodeMessage({
    type: 'NODE_CHANGES',
    sessionID: 0,
    ackID: 0,
    nodeChanges: [
      { type: 'DOCUMENT', guid: guid(0), phase: 'CREATED' },
      {
        type: 'CANVAS',
        guid: guid(1),
        phase: 'CREATED',
        parentIndex: { guid: guid(0), position: '!' }
      },
      {
        type: 'RECTANGLE',
        guid: guid(2),
        phase: 'CREATED',
        name: 'Clip',
        size: { x: 150, y: 100 },
        parentIndex: { guid: guid(1), position: '!' },
        videoPlayback,
        fillPaints: [
          {
            type: 'VIDEO' as const,
            visible: true,
            opacity: 1,
            video: { hash: new Uint8Array(20).fill(175) },
            videoFillPlayback: { ...videoFillPlayback, timelineOffsetUs: 300n }
          }
        ]
      }
    ]
  })
  return new Uint8Array(
    writeFigArchive({
      schemaDeflated: deflateSync(getSchemaBytes()),
      kiwiData: data,
      thumbnailPNG: new Uint8Array(),
      metaJSON: '{}'
    })
  ).buffer
}

test('reads native playback with no plugin metadata and patches only changed settings', async () => {
  const graph = await parseFigFile(original(), { populate: 'all' })
  const layer = pick(graph)
  expect(layer.timeline).toBeNull()
  expect(readSlideMedia(layer)).toEqual(media)
  const changed = { ...media, controls: true, rate: 1.25, muted: true, start: 0.125, volume: 0.75 }
  graph.updateNode(layer.id, { pluginData: withSlideMedia(layer, changed) })
  const bytes = await exportFigFile(graph)
  const node = expectDefined(
    parseFigBuffer(bytes.slice().buffer).nodeChanges.find((entry) => entry.name === 'Clip')
  )
  expect(node.videoPlayback).toMatchObject({
    ...videoPlayback,
    showControls: true,
    playbackRate: 1.25,
    muted: true,
    startTimeMs: 125
  })
  expect(node.fillPaints?.[0]).toMatchObject({
    videoFillPlayback: {
      ...videoFillPlayback,
      mute: true,
      volume: 0.75,
      startTimeMs: 125,
      timelineOffsetUs: 300n
    }
  })
  expect(readSlideMedia(pick(await parseFigFile(bytes.slice().buffer)))).toEqual(changed)
})

test('loads a real slide clip with both native and precise plugin timing, without creating a motion timeline', async () => {
  const graph = createDocumentGraph('slides', 'light')
  const [slide] = slides(graph)
  const precise = { ...media, start: 0.240417, volume: 0.58, mime: 'video/webm' }
  graph.createNode('RECTANGLE', slide.id, {
    name: 'Clip',
    width: 320,
    height: 180,
    fills: [{ ...colorToFill('#000000'), type: 'VIDEO', videoHash: hash }],
    pluginData: withSlideMedia(slide, precise)
  })
  const bytes = await exportFigFile(graph)
  const node = expectDefined(
    parseFigBuffer(bytes.slice().buffer).nodeChanges.find((entry) => entry.name === 'Clip')
  )
  expect(node.videoPlayback).toMatchObject(videoPlayback)
  expect(node.fillPaints?.[0]).toMatchObject({
    videoFillPlayback: { ...videoFillPlayback, volume: Math.fround(0.58) }
  })
  const layer = pick(await parseFigFile(bytes.slice().buffer))
  expect(readSlideMedia(layer)).toEqual(precise)
  expect(layer.timeline).toBeNull()
})

test('a forward slide link and its range fonts survive ID remapping, reordering and edits', async () => {
  const graph = createDocumentGraph('slides', 'light')
  const [first] = slides(graph)
  const last = createSlide(graph, expectDefined(first.parentId))
  graph.createNode('TEXT', first.id, {
    name: 'Linked text',
    text: 'Link ℹ️ open',
    fontFamily: 'Inter',
    fontWeight: 500,
    styleRuns: [
      {
        start: 0,
        length: 4,
        style: {
          fontFamily: 'Georgia',
          fontWeight: 700,
          hyperlink: { type: 'NODE', value: last.id }
        }
      },
      {
        start: 8,
        length: 4,
        style: { italic: true, hyperlink: { type: 'URL', value: 'https://example.org/a?x=3&y=4' } }
      }
    ]
  })
  const inspect = (doc: SceneGraph, source: number, target: number) => {
    const layers = slides(doc)
    const linked = expectDefined(
      doc.getChildren(layers[source].id).find((n) => n.name === 'Linked text')
    )
    expect(linked.fontFamily).toBe('Inter')
    expect(linked.fontWeight).toBe(500)
    expect(linked.styleRuns[0]).toMatchObject({
      start: 0,
      length: 4,
      style: {
        fontFamily: 'Georgia',
        fontWeight: 700,
        hyperlink: { type: 'NODE', value: layers[target].id }
      }
    })
    expect(linked.styleRuns.at(-1)).toMatchObject({
      start: 8,
      length: 4,
      style: { italic: true, hyperlink: { type: 'URL', value: 'https://example.org/a?x=3&y=4' } }
    })
    return linked
  }
  const reopened = await parseFigFile((await exportFigFile(graph)).slice().buffer)
  const link = inspect(reopened, 0, 1)
  const [a, b] = slides(reopened)
  reopened.insertChildAt(b.id, expectDefined(a.parentId), 0)
  reopened.updateNode(link.id, { fontSize: 35 })
  inspect(await parseFigFile((await exportFigFile(reopened)).slice().buffer), 1, 0)
})
