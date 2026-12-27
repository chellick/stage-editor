import * as v from 'valibot'

import { createOffscreenRenderer, type SkiaRenderer } from '@open-pencil/core/canvas'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { readFigFile } from '@open-pencil/core/io/formats/fig'
import { renderNodesToImage } from '@open-pencil/core/io/formats/raster'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { computeImageHash } from '@open-pencil/scene-graph/images'
import {
  PROTOTYPE_LIMITS,
  prototypeSchema,
  type SlidePrototype
} from '@open-pencil/scene-graph/slides'
import { sleep } from '@open-pencil/std/timing'

import {
  inspectPrototype,
  PrototypeLimitError,
  type PlannedFrame,
  type PrototypeSource
} from './plan'
import { smartLayers, smartSlots } from './smart'

export interface Snapshot {
  data: SlidePrototype
  assets: Map<string, Uint8Array>
}

export async function readPrototypeFile(file: File, signal: AbortSignal) {
  if (file.size > PROTOTYPE_LIMITS.inputBytes) throw new PrototypeLimitError()
  if (!file.size || !file.name.toLowerCase().endsWith('.fig')) throw new Error('Expected .fig')
  const graph = await readFigFile(file, { populate: 'all', signal })
  signal.throwIfAborted()
  const source = inspectPrototype(graph)
  if (!source.choices.length) throw new Error('Missing frames')
  const renderer = await createOffscreenRenderer(await getCanvasKit())
  if (!renderer) throw new Error('Renderer unavailable')
  return { source, renderer }
}

function picture(
  graph: SceneGraph,
  node: SceneNode,
  renderer: SkiaRenderer,
  width: number,
  height: number,
  preview: boolean
) {
  const page = graph.pageOf(node.id)
  if (!page) throw new Error('Missing page')
  const scale = preview
    ? Math.min(1, 600 / width, 420 / height)
    : Math.min(2, 4096 / Math.max(width, height), Math.sqrt(4_000_000 / (width * height)))
  // Only this isolated imported graph is changed. The displayed start image
  // has the device's exact viewport. A second full image backs scrollable screens.
  const prior = { width: node.width, height: node.height, rotation: node.rotation }
  const resized = width !== node.width || height !== node.height || node.rotation !== 0
  if (resized) graph.updateNode(node.id, { width, height, rotation: 0 })
  try {
    const bytes = renderNodesToImage(renderer.ck, renderer, graph, page, [node.id], {
      format: 'PNG',
      scale,
      preview: true,
      useAbsoluteBounds: true
    })
    if (!bytes) throw new Error('Could not render frame')
    return bytes
  } finally {
    if (resized) graph.updateNode(node.id, prior)
  }
}

export function previewFrame(source: PrototypeSource, node: SceneNode, renderer: SkiaRenderer) {
  return picture(source.graph, node, renderer, node.width, node.height, true)
}

/** Only collect editable faces where an animation can use them. A chain can
 * transition between any two of its destinations, and Back can pop to any frame. */
function animatedFrames(frames: PlannedFrame[]) {
  const indices = new Set<number>()
  for (const [index, { details }] of frames.entries()) {
    if (!details.actions.some((a) => a.effect === 'smart')) continue
    indices.add(index)
    for (const action of details.actions) {
      if (action.kind === 'back' || action.kind === 'close') return new Set(frames.keys())
      indices.add(action.target)
    }
  }
  return indices
}

export async function renderPrototype(
  source: PrototypeSource,
  frames: PlannedFrame[],
  renderer: SkiaRenderer,
  signal: AbortSignal,
  progress?: (count: number) => void
): Promise<Snapshot> {
  const assets = new Map<string, Uint8Array>()
  const data: SlidePrototype = { version: 1, start: 0, fit: 'FIT', hints: true, frames: [] }
  const slots = smartSlots()
  const animated = animatedFrames(frames)
  let size = 0
  function save(bytes: Uint8Array) {
    const hash = computeImageHash(bytes)
    if (!assets.has(hash)) {
      size += bytes.byteLength
      if (size > PROTOTYPE_LIMITS.outputBytes) throw new PrototypeLimitError()
      assets.set(hash, bytes)
    }
    return hash
  }
  for (const { node, details } of frames) {
    signal.throwIfAborted()
    const { width, height, contentWidth, contentHeight } = details
    const poster = save(picture(source.graph, node, renderer, width, height, false))
    const image =
      width === contentWidth && height === contentHeight
        ? poster
        : save(picture(source.graph, node, renderer, contentWidth, contentHeight, false))
    const layers = animated.has(data.frames.length)
      ? smartLayers(source.graph, node, renderer, slots, save, signal)
      : undefined
    data.frames.push({ ...details, poster, image, ...(layers ? { layers } : {}) })
    progress?.(data.frames.length)
    await sleep(0)
  }
  signal.throwIfAborted()
  return { data: v.parse(prototypeSchema, data), assets }
}
