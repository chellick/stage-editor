import { toUint8Array } from 'js-base64'

import { createDocumentGraph } from '@open-pencil/core'
import { exportFigFile } from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import type { Fill } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { computeImageHash, videoAssetKey } from '@open-pencil/scene-graph/images'
import {
  createSlide,
  defaultLayerAnimation,
  defaultSlideMedia,
  defaultSlideSettings,
  defaultSlideTransition,
  slideRows,
  withSlideMedia,
  withMediaAppearance,
  withLayerLink
} from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'
import { readFixtureBytes } from '@open-pencil/test-support/paths'

import { withField } from '@/app/editor/slides/metadata'

// Five seconds of silent mono PCM spans multiple script records in an HTML export.
function testAudio(tone: boolean) {
  const data = new Uint8Array(44 + 44100 * 2 * 5)
  const header = new DataView(data.buffer)
  const text = new TextEncoder()
  data.set(text.encode('RIFF'), 0)
  header.setUint32(4, data.length - 8, true)
  data.set(text.encode('WAVEfmt '), 8)
  header.setUint32(16, 16, true)
  header.setUint16(20, 1, true)
  header.setUint16(22, 1, true)
  header.setUint32(24, 44100, true)
  header.setUint32(28, 88200, true)
  header.setUint16(32, 2, true)
  header.setUint16(34, 16, true)
  data.set(text.encode('data'), 36)
  header.setUint32(40, data.length - 44, true)
  if (tone) {
    for (let i = 0; i < 44100 * 5; i++)
      header.setInt16(44 + 2 * i, 7000 * Math.sin((2 * Math.PI * 440 * i) / 44100), true)
  }
  return data
}

/** Fixture for the desktop offline export acceptance test. */
export async function makeOfflineDeck(tone = false) {
  const graph = createDocumentGraph('slides', 'light')
  const [slide] = slideRows(graph, graph.getPages()[0].id).flat()
  const row = expectDefined(slide.parentId)
  const hidden = createSlide(graph, row)
  graph.updateNode(hidden.id, {
    slide: { ...defaultSlideSettings(), skipped: true, notes: 'PRIVATE SKIPPED' }
  })
  const other = createSlide(graph, row)
  const end = createSlide(graph, row)
  const clip = readFixtureBytes('media/red-blue.webm')
  const hash = computeImageHash(clip)
  const png = toUint8Array(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
  )
  const imageHash = computeImageHash(png)
  graph.images.set(videoAssetKey(hash), clip)
  graph.images.set(imageHash, png)
  const media = {
    ...defaultSlideMedia(hash),
    mime: 'video/webm',
    duration: 3,
    start: 0.35,
    end: 1.75,
    muted: true,
    controls: false
  }
  const fill: Fill = {
    ...colorToFill('#000000'),
    type: 'VIDEO',
    videoHash: hash,
    imageHash,
    imageScaleMode: 'FILL'
  }
  for (const [index, s] of [slide, other].entries()) {
    graph.createNode('RECTANGLE', s.id, {
      x: 100,
      y: 320,
      width: 760,
      height: 430,
      name: 'Clip',
      fills: [
        { ...fill, filters: { contrast: 0.1, temperature: 0.05, shadows: 0.08, highlights: -0.07 } }
      ],
      cornerRadius: 28,
      pluginData: withMediaAppearance(
        { pluginData: withSlideMedia(s, media) },
        {
          hash,
          blur: 4,
          overlay: { r: 0, g: 1, b: 0, a: 0.1 }
        }
      )
    })
    graph.createNode('RECTANGLE', s.id, {
      name: 'Moving accent',
      width: 200,
      height: 45,
      x: index ? 1500 : 95,
      y: 910,
      fills: [colorToFill(index ? '#148ab9' : '#ff5c16')]
    })
    graph.createNode('TEXT', s.id, {
      name: 'Heading',
      text: index ? 'Second' : 'Hyperlink',
      x: 95,
      y: 80,
      width: 900,
      height: 140,
      fontFamily: 'Inter',
      fontSize: 85,
      fills: [colorToFill('#171717')],
      styleRuns: [
        {
          start: 0,
          length: index ? 6 : 9,
          style: { hyperlink: { type: 'URL', value: 'https://example.org/' } }
        }
      ]
    })
  }
  graph.createNode('RECTANGLE', slide.id, {
    x: 110,
    y: 760,
    width: 220,
    height: 48,
    fills: [colorToFill('#228866')],
    animation: { ...defaultLayerAnimation(1), style: 'ZOOM', duration: 0.35 }
  })
  graph.createNode('RECTANGLE', slide.id, {
    x: 390,
    y: 760,
    width: 220,
    height: 48,
    fills: [colorToFill('#478dce')],
    animation: {
      ...defaultLayerAnimation(2),
      style: 'SPIN',
      trigger: 'WITH_PREVIOUS',
      delay: 0.15,
      duration: 0.4
    }
  })
  graph.createNode('FRAME', slide.id, {
    x: 935,
    y: 300,
    width: 920,
    height: 477,
    pluginData: withField({ pluginData: [] }, 'live-v1', {
      kind: 'poll',
      question: 'Choose a destination',
      choices: ['Tokyo', 'Paris', 'London'],
      visible: true
    })
  })
  graph.updateNode(slide.id, {
    slide: {
      ...defaultSlideSettings(),
      notes: 'DO NOT SHARE </script>\nLine two',
      transition: { ...defaultSlideTransition(), style: 'SMART_ANIMATE', duration: 0.65 }
    }
  })
  graph.updateNode(other.id, {
    slide: {
      ...defaultSlideSettings(),
      notes: 'Private second',
      transition: {
        ...defaultSlideTransition(),
        style: 'PUSH_FROM_RIGHT',
        duration: 0.25,
        timing: { type: 'AFTER_DELAY', delay: 1.1 }
      }
    }
  })
  const bytes = testAudio(tone)
  const audioHash = computeImageHash(bytes)
  graph.images.set(videoAssetKey(audioHash), bytes)
  graph.createNode('RECTANGLE', end.id, {
    x: 140,
    y: 410,
    width: 800,
    height: 145,
    name: 'Narration',
    fills: [{ ...fill, videoHash: audioHash }],
    pluginData: withSlideMedia(end, {
      ...defaultSlideMedia(audioHash),
      mime: 'audio/wav',
      kind: 'audio',
      duration: 5,
      controls: false,
      muted: !tone
    })
  })
  graph.createNode('RECTANGLE', end.id, {
    x: 140,
    y: 720,
    width: 180,
    height: 64,
    name: 'Jump to start',
    cornerRadius: 18,
    fills: [colorToFill('#ff5c16')],
    pluginData: withLayerLink(end, { type: 'NODE', value: slide.id })
  })
  graph.createNode('TEXT', end.id, {
    x: 350,
    y: 720,
    width: 360,
    height: 64,
    text: 'Go home',
    fontFamily: 'Inter',
    fontSize: 42,
    fills: [colorToFill('#ffffff')],
    styleRuns: [{ start: 0, length: 7, style: { hyperlink: { type: 'NODE', value: slide.id } } }]
  })
  graph.createNode('RECTANGLE', end.id, {
    x: 940,
    y: 720,
    width: 180,
    height: 64,
    name: 'Go to website',
    cornerRadius: 18,
    fills: [colorToFill('#ff5c16')],
    pluginData: withLayerLink(end, { type: 'URL', value: 'https://example.org/site' })
  })
  graph.updateNode(end.id, { fills: [colorToFill('#2f2c56')] })
  await initCodec()
  return exportFigFile(graph)
}
