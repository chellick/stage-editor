import { expect, test } from 'bun:test'

import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'

import type { SceneGraph } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { linearGradientTransform } from '@open-pencil/scene-graph/gradient'
import { computeImageHash, videoAssetKey } from '@open-pencil/scene-graph/images'
import {
  defaultSlideMedia,
  readMediaAppearance,
  readSlideMedia,
  slideRows,
  timedBuild,
  withMediaAppearance,
  withSlideMedia
} from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'
import { readFixtureBytes } from '@open-pencil/test-support/paths'

import { renderNodesToPPTX } from '#core/io/formats/pptx/export'
import { readPPTXDocument } from '#core/io/formats/pptx/import'

import { TINY_PNG } from './export/helpers'
import { interoperabilitySample } from './export/interop'

function slides(graph: SceneGraph) {
  return slideRows(graph, graph.getPages()[0].id).flat()
}
async function exportSlides(graph: SceneGraph) {
  return expectDefined(
    await renderNodesToPPTX(
      graph,
      graph.getPages()[0].id,
      slides(graph).map((s) => s.id)
    )
  )
}
function layer(graph: SceneGraph, slide: number, name: string) {
  return expectDefined(
    graph.getChildren(slides(graph)[slide].id).find((n) => n.name === name),
    name
  )
}
function verifyMotion(graph: SceneGraph) {
  const [slide] = slides(graph)
  const steps = timedBuild(graph, slide.id)
  expect(steps.map((s) => s.onClick)).toEqual([false, true, true, true])
  const fx = steps.flatMap((s) => s.layers)
  expect(fx.map((v) => v.step.animation.style)).toEqual([
    'FADE',
    'SLIDE_FROM_RIGHT',
    'SPIN',
    'ZOOM',
    'SLIDE_FROM_TOP',
    'ZOOM'
  ])
  expect(fx.map((v) => Math.round(v.start * 1000))).toEqual([140, 120, 180, 1110, 210, 100])
  expect(fx.map((v) => Math.round(v.seconds * 1000))).toEqual([240, 810, 380, 500, 660, 500])
  expect(fx[4].step.animation.phase).toBe('OUT')
  const grouped = graph.getChildren(fx[5].id)
  expect(grouped.map((k) => k.type)).toEqual(['RECTANGLE', 'TEXT'])
  expect(grouped[1].text).toBe('Keep grouped text editable')
}
test('PowerPoint builds work from standard timing XML without Stage data, including an editable group', async () => {
  const data = await exportSlides(interoperabilitySample().graph)
  const files = unzipSync(data)
  const path = 'ppt/slides/slide1.xml'
  const text = strFromU8(files[path])
  expect(text).toContain('<p:grpSp>')
  expect(text).toContain('!!')
  expect(strFromU8(files['ppt/slides/slide2.xml'])).toContain(':morph')
  const original = readPPTXDocument({ data })
  verifyMotion(original)
  expect(layer(original, 0, 'Title').text).toBe('Presentation motion')
  expect(slides(original)[0].slide?.transition?.style).toBe('SMART_ANIMATE')
  files[path] = strToU8(text.replace(/<p:extLst>[\s\S]*?<\/p:extLst>/g, ''))
  expect(strFromU8(files[path])).not.toContain('sx:build')
  verifyMotion(readPPTXDocument({ data: zipSync(files) }))
})

test('editable gradient shapes, text, radial fills, nested opacity and a second slide size', async () => {
  const {
    graph,
    slides: [, second]
  } = interoperabilitySample()
  graph.updateNode(second.id, { width: 1800, height: 1800 })
  const data = await exportSlides(graph)
  const reloaded = readPPTXDocument({ data })
  const [start, end] = slides(reloaded)
  expect([start.width, start.height, end.width, end.height]).toEqual([1600, 900, 1800, 1800])
  const rect = layer(reloaded, 1, 'Gradient')
  expect(rect.x).toBeCloseTo(100)
  expect(rect.y).toBeCloseTo(320)
  expect(rect.width).toBeCloseTo(600)
  expect(rect.fills[0].type).toBe('GRADIENT_LINEAR')
  expect(rect.fills[0].gradientStops?.find((s) => s.position === 0.5)?.color.a).toBeCloseTo(0.6)
  expect(layer(reloaded, 1, 'Sun').fills[0].type).toBe('GRADIENT_RADIAL')
  const title = layer(reloaded, 1, 'Gradient label')
  expect(title.type).toBe('TEXT')
  expect(title.text).toBe('Gradient title')
  expect(title.fills[0].type).toBe('GRADIENT_LINEAR')
  const shadow = layer(reloaded, 1, 'Shadow')
  expect(shadow.fills[0].opacity * shadow.fills[0].color.a * shadow.opacity).toBeCloseTo(0.25)
})
test('clip video without flattening, preserve blur, filter, tint, fit and rounded picture geometry', async () => {
  const {
    graph,
    slides: [first]
  } = interoperabilitySample()
  const bytes = readFixtureBytes('media/red-blue.webm')
  const hash = computeImageHash(bytes),
    imageHash = computeImageHash(TINY_PNG)
  graph.images.set(imageHash, TINY_PNG)
  graph.images.set(videoAssetKey(hash), bytes)
  const frame = graph.createNode('FRAME', first.id, {
    x: 160,
    y: 120,
    width: 100,
    height: 100,
    fills: [],
    clipsContent: true
  })
  const fill = {
    ...colorToFill('#334455'),
    imageHash,
    opacity: 0.8,
    filters: { contrast: 0.32, temperature: -0.08 }
  }
  const appearance = { hash, blur: 6, overlay: { r: 0.9, g: 0.6, b: 0.2, a: 0.25 } }
  const media = { ...defaultSlideMedia(hash), mime: 'video/webm' }
  const pluginData = withSlideMedia(frame, media)
  graph.createNode('RECTANGLE', frame.id, {
    name: 'Video',
    x: -50,
    width: 200,
    height: 100,
    fills: [{ ...fill, type: 'VIDEO', videoHash: hash, imageScaleMode: 'FILL' }],
    pluginData: withMediaAppearance({ pluginData }, appearance)
  })
  graph.createNode('RECTANGLE', first.id, {
    name: 'Still',
    x: 200,
    y: 80,
    width: 400,
    height: 100,
    cornerRadius: 8,
    fills: [{ ...fill, type: 'IMAGE', imageScaleMode: 'FIT' }]
  })
  const data = await exportSlides(graph)
  const xml = strFromU8(unzipSync(data)['ppt/slides/slide1.xml'])
  expect(xml).toContain('<a:blur')
  expect(xml).toContain('<a:fillOverlay')
  const loaded = readPPTXDocument({ data })
  const clip = layer(loaded, 0, 'Video')
  expect(clip.x).toBeCloseTo(160)
  expect(clip.width).toBeCloseTo(100)
  expect(clip.fills[0].imageTransform?.m02).toBeCloseTo(0.25)
  expect(clip.fills[0].imageTransform?.m00).toBeCloseTo(0.5)
  expect(clip.fills[0].filters?.temperature).toBeCloseTo(-0.08)
  expect(clip.fills[0].opacity).toBeCloseTo(0.8)
  expect(readSlideMedia(clip)?.hash).toBe(hash)
  expect(readMediaAppearance(clip)).toEqual(appearance)
  const plain = unzipSync(data)
  plain['ppt/slides/slide1.xml'] = strToU8(xml.replace(/<sx:playback[^>]*\/>/g, ''))
  const native = readPPTXDocument({ data: zipSync(plain) })
  const appearanceOnly = readMediaAppearance(layer(native, 0, 'Video'))
  expect(appearanceOnly?.blur).toBeCloseTo(6, 2)
  expect(appearanceOnly?.overlay.a).toBeCloseTo(0.25)
  expect(appearanceOnly?.overlay.g).toBeCloseTo(0.6, 2)
  const still = layer(loaded, 0, 'Still')
  expect(still.x).toBeCloseTo(200)
  expect(still.width).toBeCloseTo(400)
  expect(still.cornerRadius).toBeCloseTo(8)
  expect(still.fills[0].imageScaleMode).toBe('FIT')
})
test('unscaled diagonal gradient on a wide shape uses page-space angles', async () => {
  const { graph } = interoperabilitySample()
  const source = layer(graph, 1, 'Gradient')
  graph.updateNode(source.id, {
    fills: [
      {
        ...source.fills[0],
        gradientTransform: linearGradientTransform({ x: 0, y: 0 }, { x: 1, y: 1 })
      }
    ]
  })
  const reloaded = readPPTXDocument({ data: await exportSlides(graph) })
  const matrix = expectDefined(layer(reloaded, 1, 'Gradient').fills[0].gradientTransform)
  expect(matrix.m00).toBeCloseTo(0.5, 5)
  expect(matrix.m01).toBeCloseTo(0.5, 5)
})
