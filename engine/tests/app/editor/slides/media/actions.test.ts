import { afterEach, describe, expect, test } from 'bun:test'

import { unzipSync } from 'fflate'
import { toUint8Array } from 'js-base64'

import { createDocumentGraph, createEditor, type Editor } from '@open-pencil/core'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { computeImageHash, videoAssetKey } from '@open-pencil/scene-graph/images'
import { defaultSlideMedia, readSlideMedia, slideRows } from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

import {
  changePlayback,
  mediaSlide,
  placePreparedMedia,
  replacePreparedMedia,
  useMediaAsBackground
} from '@/app/editor/slides/media/actions'
import {
  cover,
  moveCrop,
  zoomCrop,
  reframe,
  zoomFor,
  cropTransform
} from '@/app/editor/slides/media/crop'
import { mediaType, type PreparedMedia } from '@/app/editor/slides/media/files'
import { mediaTracks, playbackRange, trimChange } from '@/app/editor/slides/media/playback'

const sessions: Editor[] = []
afterEach(() => {
  for (const editor of sessions.splice(0)) editor.dispose()
})

function setup() {
  const editor = createEditor()
  sessions.push(editor)
  editor.replaceGraph(createDocumentGraph('slides', 'light'))
  const slide = expectDefined(mediaSlide(editor))
  editor.focusSlide(slide.id)
  return { editor, slide }
}

const bytes = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])
const settings = { ...defaultSlideMedia(computeImageHash(bytes)), duration: 10, mime: 'video/mp4' }
const poster = new Uint8Array([1, 2, 3])
const video: PreparedMedia = {
  width: 3840,
  height: 2160,
  name: 'Intro',
  clip: { bytes, settings },
  poster
}
const key = videoAssetKey(settings.hash)

describe('media in a slide', () => {
  test('file type can be absent, unsupported files stay out', () => {
    expect(mediaType({ name: 'A.M4V', type: '' })).toBe('video/mp4')
    expect(mediaType({ name: 'Clip', type: 'audio/webm;codecs=opus' })).toBe('audio/webm')
    expect(mediaType({ name: 'Other.png', type: 'image/png' })).toBeUndefined()
  })

  test('a large clip fits the slide at the drop point and restores with undo/redo', () => {
    const { editor, slide } = setup()
    const { graph } = editor
    placePreparedMedia(editor, slide, [video], graph.getAbsolutePosition(slide.id))
    const [layer] = graph.getChildren(slide.id)
    expect([layer.x, layer.y]).toEqual([0, 0])
    expect(layer.width).toBeLessThan(slide.width)
    expect(layer.width / layer.height).toBeCloseTo(16 / 9)
    expect(readSlideMedia(layer)).toEqual(settings)
    expect(graph.images.get(key)).toBe(bytes)
    changePlayback(editor, layer.id, { loop: true })
    expect(readSlideMedia(layer)?.loop).toBe(true)
    editor.undo.undo()
    expect(readSlideMedia(expectDefined(graph.getNode(layer.id)))?.loop).toBe(false)
    editor.undo.undo()
    expect(graph.getNode(layer.id)).toBeUndefined()
    editor.undo.redo()
    expect(readSlideMedia(expectDefined(graph.getNode(layer.id)))).toEqual(settings)
    expect(graph.images.get(key)).toBe(bytes)
  })

  test('copy brings both clip and poster to a new document without duplicating clip bytes', async () => {
    const { editor, slide } = setup()
    placePreparedMedia(editor, slide, [video])
    const snapshot = expectDefined((await editor.prepareCopy()).snapshot)
    expect(snapshot.images.get(key)).toBe(bytes)
    const target = setup()
    await target.editor.pasteSnapshot(snapshot)
    const [copy] = target.editor.graph.getChildren(target.slide.id)
    expect(readSlideMedia(copy)).toEqual(settings)
    expect(target.editor.graph.images.get(key)).toBe(bytes)
    expect(target.editor.graph.images.get(computeImageHash(poster))).toEqual(poster)
  })

  test('two copies, one file, independent trim and controls after full and patched deck saves', async () => {
    const { editor, slide } = setup()
    placePreparedMedia(editor, slide, [video, video])
    const [layer] = editor.graph.getChildren(slide.id)
    const changes = {
      autoplay: true,
      controls: false,
      start: 2,
      end: 9,
      rate: 1.5,
      muted: true,
      volume: 0.6
    }
    changePlayback(editor, layer.id, changes, 'FIT')
    const saved = await exportFigFile(editor.graph)
    const members = unzipSync(saved)
    expect(members[key]).toEqual(bytes)
    expect(members['images/' + settings.hash]).toBeUndefined()
    expect(members['images/' + computeImageHash(poster)]).toEqual(poster)
    const opened = await parseFigFile(saved.slice().buffer, { populate: 'first-page' })
    const [first] = slideRows(opened, opened.getPages()[0].id).flat()
    const [left, right] = opened.getChildren(first.id)
    expect(readSlideMedia(left)).toEqual({ ...settings, ...changes })
    expect(readSlideMedia(right)).toEqual(settings)
    expect(left.fills[0].imageScaleMode).toBe('FIT')
    expect(opened.images.get(key)).toEqual(bytes)
    opened.updateNode(right.id, { name: 'Renamed' })
    const patched = await exportFigFile(opened)
    expect(unzipSync(patched)[key]).toEqual(bytes)
    const reopened = await parseFigFile(patched.slice().buffer)
    expect(reopened.images.get(key)).toEqual(bytes)
    expect(readSlideMedia(expectDefined(reopened.getNode(left.id)))).toEqual({
      ...settings,
      ...changes
    })
  })

  test('deleting the last copy from a reopened deck frees the embedded clip on save', async () => {
    const { editor, slide } = setup()
    placePreparedMedia(editor, slide, [video, video])
    const saved = await exportFigFile(editor.graph)
    const reopened = await parseFigFile(saved.slice().buffer, { populate: 'first-page' })
    const [page] = reopened.getPages()
    const [frame] = slideRows(reopened, page.id).flat()
    const [a, b] = reopened.getChildren(frame.id)
    reopened.deleteNode(a.id)
    expect(unzipSync(await exportFigFile(reopened))[key]).toEqual(bytes)
    reopened.deleteNode(b.id)
    expect(unzipSync(await exportFigFile(reopened))[key]).toBeUndefined()
  })

  test('undo keeps the removed clip in memory for redo, but a new save leaves it out', async () => {
    const { editor, slide } = setup()
    placePreparedMedia(editor, slide, [video])
    editor.undo.undo()
    expect(unzipSync(await exportFigFile(editor.graph))[key]).toBeUndefined()
  })
})

test('background conversion carries the real clip, trim and poster, and restores the layer with undo', async () => {
  const { editor, slide } = setup()
  const { graph } = editor
  placePreparedMedia(editor, slide, [video])
  const [layer] = graph.getChildren(slide.id)
  changePlayback(editor, layer.id, { start: 1, end: 4, rate: 1.5 })
  useMediaAsBackground(editor, layer.id)
  expect(graph.getNode(layer.id)).toBeUndefined()
  expect(slide.fills[0].imageHash).toBe(computeImageHash(poster))
  const expected = {
    ...settings,
    start: 1,
    end: 4,
    rate: 1.5,
    autoplay: true,
    controls: false,
    muted: true,
    loop: true
  }
  expect(readSlideMedia(slide)).toEqual(expected)
  expect(mediaTracks(graph, slide, null).clips.map((track) => track.id)).toEqual([slide.id])
  const saved = await exportFigFile(graph)
  const reopened = await parseFigFile(saved.slice().buffer)
  const [restored] = slideRows(reopened, reopened.getPages()[0].id).flat()
  expect(readSlideMedia(restored)).toEqual(expected)
  editor.undo.undo()
  expect(readSlideMedia(expectDefined(graph.getNode(slide.id)))).toBeNull()
  expect(readSlideMedia(expectDefined(graph.getNode(layer.id)))?.start).toBe(1)
})

test('an image replaces a video background and undo restores the clip and its settings', () => {
  const { editor, slide } = setup()
  const { graph } = editor
  placePreparedMedia(editor, slide, [video])
  useMediaAsBackground(editor, graph.getChildren(slide.id)[0].id)
  const clip = readSlideMedia(slide)
  placePreparedMedia(editor, slide, [{ ...video, clip: undefined, name: 'Image' }])
  const [image] = graph.getChildren(slide.id)
  useMediaAsBackground(editor, image.id)
  expect(readSlideMedia(slide)).toBeNull()
  expect(slide.fills[0].type).toBe('IMAGE')
  expect(graph.getNode(image.id)).toBeUndefined()
  editor.undo.undo()
  expect(readSlideMedia(expectDefined(graph.getNode(slide.id)))).toEqual(clip)
  expect(graph.getNode(image.id)?.name).toBe('Image')
})

test('invisible clips and clips waiting for their slide build step do not play', () => {
  const { editor, slide } = setup()
  const { graph } = editor
  placePreparedMedia(editor, slide, [video, video])
  const [first, second] = graph.getChildren(slide.id)
  graph.updateNode(first.id, { visible: false })
  expect(mediaTracks(graph, slide, null).clips.map((track) => track.id)).toEqual([second.id])
  expect(mediaTracks(graph, slide, null, new Set([second.id])).clips).toHaveLength(0)
})

test('trim endpoints cannot cross and a natural endpoint follows a replacement clip', () => {
  expect(trimChange(settings, 10, 'start', 100)).toEqual({ duration: 10, start: 9.95, end: 0 })
  expect(trimChange({ ...settings, start: 2 }, 9, 'end', -1)).toEqual({
    duration: 9,
    start: 2,
    end: 2.05
  })
  expect(playbackRange({ ...settings, start: 1, end: 8 }, 3)).toEqual({
    duration: 3,
    start: 1,
    end: 3
  })
})

test('media candidates follow visibility, layer reparenting, fills and late image data', () => {
  const { editor, slide } = setup()
  const { graph } = editor
  placePreparedMedia(editor, slide, [video])
  const [movie] = graph.getChildren(slide.id)
  const frame = graph.createNode('FRAME', slide.id, { visible: false })
  const tracks = () => mediaTracks(graph, slide, null)
  expect(tracks().clips).toHaveLength(1)
  graph.reparentNode(movie.id, frame.id)
  expect(tracks().clips).toHaveLength(0)
  graph.updateNode(frame.id, { visible: true })
  expect(tracks().clips[0].id).toBe(movie.id)
  expect(mediaTracks(graph, slide, null, new Set([frame.id])).clips).toHaveLength(0)
  graph.updateNode(movie.id, { fills: [] })
  expect(tracks().clips).toHaveLength(0)
  const bytes = new Uint8Array([71, 73, 70, 56, 57, 97])
  const hash = computeImageHash(bytes)
  graph.updateNode(movie.id, {
    fills: [
      {
        type: 'IMAGE',
        imageHash: hash,
        visible: true,
        opacity: 1,
        color: { r: 0, g: 0, b: 0, a: 1 }
      }
    ]
  })
  expect(tracks().gifs).toHaveLength(0)
  graph.images.set(hash, bytes)
  expect(tracks().gifs[0].id).toBe(movie.id)
  graph.deleteNode(frame.id)
  expect(tracks().gifs).toHaveLength(0)
})

test('crop preserves its focus across aspect ratios without stretching', () => {
  const box = { width: 160, height: 90 }
  const source = { width: 320, height: 180 }
  const portrait = { width: 90, height: 160 }
  const base = cover(box, source)
  const crop = moveCrop(zoomCrop(base, base, 2), 1, -1)
  expect(crop).toEqual({ m00: 0.5, m01: 0, m02: 0, m10: 0, m11: 0.5, m12: 0.5 })
  expect(cropTransform(crop, box.width, box.height)).toBe('matrix(2,0,0,2,0,-90)')
  const replaced = reframe(crop, box, source, portrait)
  expect(zoomFor(cover(box, portrait), replaced)).toBeCloseTo(2)
  expect((replaced.m00 * portrait.width) / (replaced.m11 * portrait.height)).toBeCloseTo(16 / 9)
  expect(replaced.m02).toBeCloseTo(0)
  expect(replaced.m12 + replaced.m11 * 0.5).toBeCloseTo(0.75)
})

test('replacement keeps trim, crop, extra fills and manual names as one edit', async () => {
  const { editor, slide } = setup()
  const { graph } = editor
  const tiny = toUint8Array(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
  )
  placePreparedMedia(editor, slide, [{ ...video, poster: tiny, width: 80, height: 80 }])
  const [layer] = graph.getChildren(slide.id)
  graph.updateNode(layer.id, { name: 'Hero', fills: [...layer.fills, colorToFill('#336699')] })
  const crop = { m00: 0.5, m01: 0, m02: 0.25, m10: 0, m11: 0.5, m12: 0.25 }
  changePlayback(editor, layer.id, { loop: true, start: 2, end: 6, rate: 1.5 }, crop)
  const data = new Uint8Array([5, 6, 7])
  const next = computeImageHash(data)
  replacePreparedMedia(editor, layer, {
    ...video,
    name: 'New.mp4',
    poster: tiny,
    width: 120,
    height: 120,
    clip: {
      bytes: data,
      settings: { ...settings, hash: next, duration: 5 }
    }
  })
  expect(layer.fills[0].imageTransform).toEqual(crop)
  expect(layer.fills).toHaveLength(2)
  expect(layer.name).toBe('Hero')
  expect(readSlideMedia(layer)).toMatchObject({
    hash: next,
    start: 2,
    end: 0,
    rate: 1.5,
    loop: true
  })
  const saved = await parseFigFile(await exportFigFile(graph))
  const restored = expectDefined([...saved.nodes.values()].find((item) => item.name === 'Hero'))
  expect(restored.fills[0].imageScaleMode).toBe('CROP')
  expect(restored.fills[0].imageTransform).toEqual(crop)
  expect(saved.images.has(key)).toBe(false)
  editor.undo.undo()
  expect(readSlideMedia(expectDefined(graph.getNode(layer.id)))).toMatchObject({
    hash: settings.hash,
    start: 2,
    end: 6
  })
})
