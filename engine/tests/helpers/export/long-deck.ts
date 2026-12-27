import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { createDocumentGraph } from '@open-pencil/core'
import { exportFigFile } from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { computeImageHash, videoAssetKey } from '@open-pencil/scene-graph/images'
import {
  createSlide,
  createSlideRow,
  defaultLayerAnimation,
  defaultSlideMedia,
  defaultSlideTransition,
  slideGrid,
  slideRows,
  withSlideMedia
} from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'
import { repoPath } from '@open-pencil/test-support/paths'

const sectionLength = 20
const topics = [
  'Station reliability',
  'Flight planning',
  'Orbital survey',
  'Ground operations',
  'Launch readiness'
]
const summaries = [
  'More contact time keeps the sample rate high',
  'A shorter queue frees up the next orbit',
  'A new receiver improves coverage over water',
  'Ground teams clear the morning backlog',
  'Calibration improves as the sun moves west'
]
const accents = ['#57e0ff', '#ffe481', '#98e699', '#ff855b', '#dfbaff']

function content(
  graph: SceneGraph,
  slide: SceneNode,
  index: number,
  imageHash: string,
  videoHash: string
) {
  const n = index + 1
  const i = Math.floor(index / sectionLength) % topics.length
  const accent = accents[i]
  const title = topics[i]
  const pass = 100 + index
  const photo = index % 4 === 0
  const movie = index % 12 === 0
  const theme = ['#091e2a', '#242130', '#102922', '#251e18', '#181729'][i]
  graph.updateNode(slide.id, {
    x: (index % sectionLength) * 2160,
    y: 0,
    name: String(n),
    fills: [colorToFill(theme)],
    slide: {
      notes:
        'Briefing ' + n + ' · ' + title + '\nCompare pass ' + pass + ' with the last night shift.',
      skipped: false,
      transition: index % 7 === 0 ? { ...defaultSlideTransition(), style: 'DISSOLVE' } : null
    }
  })
  function label(
    parent: string,
    text: string,
    x: number,
    y: number,
    width: number,
    fontSize: number,
    weight = 500,
    color = '#ffffff'
  ) {
    return graph.createNode('TEXT', parent, {
      name: text,
      text,
      x,
      y,
      width,
      height: fontSize * 1.35,
      fontFamily: 'Inter',
      fontWeight: weight,
      fontSize,
      textAutoResize: 'HEIGHT',
      fills: [colorToFill(color)]
    })
  }
  function box(
    parent: string,
    name: string,
    x: number,
    y: number,
    width: number,
    height: number,
    color: string,
    radius = 0
  ) {
    return graph.createNode('RECTANGLE', parent, {
      name,
      x,
      y,
      width,
      height,
      cornerRadius: radius,
      fills: [colorToFill(color)]
    })
  }
  label(slide.id, 'ORBIT    /    ' + title.toUpperCase(), 94, 78, 1000, 30, 700, accent)
  label(slide.id, 'PASS ' + pass, 1612, 78, 230, 30, 600)
  const heading = label(slide.id, summaries[index % summaries.length], 90, 182, 1700, 68, 600)
  if (index % 9 === 0) graph.updateNode(heading.id, { animation: defaultLayerAnimation(0) })
  box(slide.id, 'Rule', 94, 333, 1732, 2, accent)
  const metrics = ['Coverage', 'Signal quality', 'Time to uplink']
  for (let m = 0; m < metrics.length; m++) {
    const frame = graph.createNode('FRAME', slide.id, {
      name: metrics[m],
      x: 92,
      y: 383 + m * 184,
      width: 580,
      height: 164,
      cornerRadius: 22,
      fills: [{ ...colorToFill('#ffffff'), opacity: 0.075 }]
    })
    label(frame.id, metrics[m], 31, 26, 480, 28)
    const value = 62 + ((n * 3 + m * 11) % 36)
    label(frame.id, m === 2 ? value + ' s' : value + '%', 29, 63, 480, 54, 600, accent)
    box(frame.id, 'Trend', 415, 86, Math.round(value * 1.3), 9, accent, 4)
  }
  if (photo) {
    const fill = { ...colorToFill(theme), imageHash, imageScaleMode: 'FILL' as const }
    const media = {
      ...defaultSlideMedia(videoHash),
      mime: 'video/webm',
      duration: 3,
      loop: true,
      muted: true
    }
    graph.createNode('RECTANGLE', slide.id, {
      name: movie ? 'Telemetry.webm' : 'Night pass',
      x: 730,
      y: 383,
      width: 1096,
      height: 532,
      fills: [movie ? { ...fill, type: 'VIDEO', videoHash } : { ...fill, type: 'IMAGE' }],
      pluginData: movie ? withSlideMedia({ pluginData: [] }, media) : []
    })
  } else {
    label(slide.id, 'Contact time by minute', 756, 389, 850, 33, 600)
    for (let b = 0; b < 12; b++) {
      const height = 80 + Math.round((1 + Math.sin((b + index) * 0.54)) * 153)
      box(
        slide.id,
        'Minute ' + (b + 1),
        757 + b * 88,
        879 - height,
        66,
        height,
        b === index % 12 ? '#ffffff' : accent,
        9
      )
    }
    label(slide.id, '00:00', 758, 889, 150, 22)
    label(slide.id, '00:12', 1734, 889, 150, 22)
  }
  label(slide.id, 'Field report   /   ' + String(n).padStart(3, '0'), 95, 981, 780, 25, 500, accent)
}

async function generate(count: number) {
  if (![100, 500].includes(count)) throw new Error('Expected 100 or 500 slides')
  const started = performance.now()
  const graph = createDocumentGraph('slides', 'light')
  const page = graph.getPages()[0]
  const grid = expectDefined(slideGrid(graph, page.id))
  const [first] = slideRows(graph, page.id).flat()
  const image = await readFile(repoPath('public/orbit-cover.jpg'))
  const video = await readFile(repoPath('tests/fixtures/media/split.webm'))
  const imageHash = computeImageHash(image)
  const videoHash = computeImageHash(video)
  graph.images.set(imageHash, image)
  graph.images.set(videoAssetKey(videoHash), video)
  let row = expectDefined(first.parentId)
  for (let index = 0; index < count; index++) {
    if (index % sectionLength === 0) {
      if (index) row = createSlideRow(graph, grid.id).id
      graph.updateNode(row, {
        name: 'Section ' + (index / sectionLength + 1),
        x: 240,
        y: 240 + Math.floor(index / sectionLength) * 1680,
        width: 42960,
        height: 1080
      })
    }
    content(graph, index ? createSlide(graph, row) : first, index, imageHash, videoHash)
  }
  graph.updateNode(grid.id, { width: 43440, height: Math.ceil(count / sectionLength) * 1680 })
  await initCodec()
  const bytes = await exportFigFile(graph, { pageId: page.id, documentName: 'Long-' + count })
  const folder = repoPath('scratch/media/long')
  await mkdir(folder, { recursive: true })
  await writeFile(path.join(folder, 'Long-' + count + '.deck'), bytes)
  console.debug({
    count,
    nodes: graph.nodes.size,
    bytes: bytes.length,
    elapsed: Math.round(performance.now() - started)
  })
}
await generate(Number(process.argv[2]))
