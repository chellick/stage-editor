import { clamp } from 'es-toolkit/math'
import { isEqual } from 'es-toolkit'

import { resolveEditorProfile, type Editor } from '@open-pencil/core'
import type { Fill, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { BLACK } from '@open-pencil/scene-graph/constants'
import { computeImageHash, imageSize, videoAssetKey } from '@open-pencil/scene-graph/images'
import type { Rect, Vector } from '@open-pencil/scene-graph/primitives'
import {
  readSlideMedia, readMediaAppearance, withMediaAppearance,
  slideRows,
  withSlideMedia,
  type SlideMedia
} from '@open-pencil/scene-graph/slides'
import { messageStores } from '@open-pencil/vue/i18n'

import { reframe, type Crop } from './crop'
import { mediaType, type PreparedMedia } from './files'
import { importAsset } from './ingest'

/** In grid view a drop targets the slide under the pointer, not a previous selection. */
export function mediaSlide(editor: Editor, at?: Vector): SceneNode | undefined {
  const { graph, state } = editor
  const focused = state.focusedSlideId && graph.getNode(state.focusedSlideId)
  if (focused && focused.type === 'SLIDE') return focused
  const slides = slideRows(graph, state.currentPageId).flat()
  if (at) {
    const hit = slides.find((slide) => {
      const { x, y } = graph.getAbsolutePosition(slide.id)
      return at.x >= x && at.y >= y && at.x <= x + slide.width && at.y <= y + slide.height
    })
    if (hit) return hit
  }
  for (const id of state.selectedIds) {
    const slide = graph.closest(id, (node) => node.type === 'SLIDE')
    if (slide) return slide
  }
  return slides.at(0)
}

export function canEditMedia(editor: Editor, target: SceneNode | undefined): target is SceneNode {
  const profile = resolveEditorProfile(editor.state)
  return Boolean(
    target &&
    profile.edits &&
    profile.layerEdits === 'all' &&
    !editor.state.presentation &&
    !editor.graph.closest(target.id, (node) => node.locked)
  )
}

/** Keep all files dropped together visible. A single file is centred on the drop point. */
export function mediaBox(
  slide: Rect,
  asset: PreparedMedia,
  index: number,
  count: number,
  at?: Vector
): Rect {
  const columns = Math.ceil(Math.sqrt(count))
  const rows = Math.ceil(count / columns)
  const cellWidth = slide.width / columns
  const cellHeight = slide.height / rows
  const margin = count === 1 ? 0.72 : 0.9
  const scale = Math.min(
    1,
    (margin * cellWidth) / asset.width,
    (margin * cellHeight) / asset.height
  )
  const width = asset.width * scale
  const height = asset.height * scale
  const cx = count === 1 && at ? at.x : ((index % columns) + 0.5) * cellWidth
  const cy = count === 1 && at ? at.y : (Math.floor(index / columns) + 0.5) * cellHeight
  return {
    x: clamp(cx - width / 2, 0, slide.width - width),
    y: clamp(cy - height / 2, 0, slide.height - height),
    width,
    height
  }
}

function storePoster(graph: SceneGraph, poster: Uint8Array) {
  const imageHash = computeImageHash(poster)
  if (!graph.images.has(imageHash)) graph.images.set(imageHash, poster)
  return imageHash
}

export function saveAsset(graph: SceneGraph, node: Pick<SceneNode, 'pluginData'>, asset: PreparedMedia) {
  const fill: Fill = {
    type: asset.clip ? 'VIDEO' : 'IMAGE',
    color: BLACK,
    opacity: 1,
    visible: true,
    imageHash: storePoster(graph, asset.poster),
    imageScaleMode: 'FILL'
  }
  if (asset.clip) {
    const { bytes, settings } = asset.clip
    const key = videoAssetKey(settings.hash)
    if (!graph.images.has(key)) graph.images.set(key, bytes)
    fill.videoHash = settings.hash
  }
  return {
    name: asset.name,
    fills: [fill],
    pluginData: withSlideMedia(node, asset.clip?.settings ?? null)
  }
}

export function placePreparedMedia(
  editor: Editor,
  slide: SceneNode,
  assets: PreparedMedia[],
  point?: Vector
) {
  if (!assets.length || !canEditMedia(editor, slide)) return
  const graph = editor.graph
  const origin = graph.getAbsolutePosition(slide.id)
  const at = point && { x: point.x - origin.x, y: point.y - origin.y }
  const label = messageStores.media.get().insertMedia
  editor.recordEdit({ label, selection: 'restore', ownStep: true }, () => {
    const ids = assets.map((asset, index) => {
      const rect = mediaBox(slide, asset, index, assets.length, at)
      const content = saveAsset(graph, { pluginData: [] }, asset)
      return graph.createNode('RECTANGLE', slide.id, { ...content, ...rect }).id
    })
    editor.setTool('SELECT')
    editor.select(ids)
  })
  editor.requestRender()
}

/** Prepare bytes outside the undo transaction and recheck the document after decoding. */
export async function insertSlideMedia(
  editor: Editor,
  files: readonly File[],
  at?: Vector
): Promise<string[]> {
  const target = mediaSlide(editor, at)
  if (!canEditMedia(editor, target)) return files.map((file) => file.name)
  const { graph } = editor
  const page = editor.state.currentPageId
  const assets: PreparedMedia[] = []
  const errors: string[] = []
  // A single decoder at a time avoids exhausting hardware codec slots on a batch drop.
  for (const file of files) {
    try {
      const asset = await importAsset(editor, file)
      if (!asset) return []
      assets.push(asset)
    } catch {
      errors.push(file.name)
    }
  }
  const slide = graph.getNode(target.id)
  if (
    editor.graph !== graph ||
    page !== editor.state.currentPageId ||
    !canEditMedia(editor, slide) ||
    (editor.state.focusedSlideId && slide.id !== editor.state.focusedSlideId)
  )
    return files.map((file) => file.name)
  placePreparedMedia(editor, slide, assets, at)
  return errors
}

function activeMediaTarget(editor: Editor, node: SceneNode) {
  return (
    editor.state.selectedIds.has(node.id) ||
    (node.type === 'SLIDE' &&
      editor.state.focusedSlideId === node.id &&
      !editor.state.selectedIds.size)
  )
}

export async function replaceSlideMedia(editor: Editor, id: string, file: File) {
  const { graph } = editor
  const initial = graph.getNode(id)
  if (!canEditMedia(editor, initial)) return
  const before = initial.fills
  const asset = await importAsset(editor, file)
  if (!asset) return
  const node = graph.getNode(id)
  if (
    editor.graph !== graph ||
    !canEditMedia(editor, node) ||
    !activeMediaTarget(editor, node) ||
    !isEqual(node.fills, before)
  )
    return
  replacePreparedMedia(editor, node, asset)
}

/** Apply replacement in one edit. Keep timing when the new source spans
 * those timestamps, as well as manual layer names and unrelated paints. */
export function replacePreparedMedia(editor: Editor, node: SceneNode, asset: PreparedMedia) {
  const graph = editor.graph
  if (!canEditMedia(editor, node) || !activeMediaTarget(editor, node)) return
  const original = readSlideMedia(node)
  if (node.type === 'SLIDE' && asset.clip?.settings.kind === 'audio')
    throw new Error(messageStores.media.get().unsupportedClip)
  // A new template slot has only a solid fill. The same action also replaces a still image.
  const previous = original
    ? node.fills.find((fill) => fill.videoHash === original.hash)
    : node.fills.find((fill) => fill.type === 'IMAGE')
  const source = previous?.imageHash && graph.images.get(previous.imageHash)
  const sameKind = original?.kind === asset.clip?.settings.kind
  if (asset.clip && original) {
    const { autoplay, controls, loop, muted, volume, rate, start, end } = original
    const { duration } = asset.clip.settings
    const keep = sameKind && start < duration
    asset = {
      ...asset,
      clip: {
        ...asset.clip,
        settings: {
          ...asset.clip.settings,
          autoplay,
          controls,
          loop,
          muted,
          volume,
          rate,
          start: keep ? start : 0,
          end: keep && end > start && end < duration ? end : 0
        }
      }
    }
  }
  editor.recordEdit(
    { label: messageStores.media.get().replaceMedia, selection: 'keep', ownStep: true },
    () => {
      const replacement = saveAsset(graph, node, asset)
      const next = replacement.fills[0]
      const fills = previous
        ? node.fills.map((fill): Fill => {
            if (fill !== previous) return fill
            const oldSize = source ? imageSize(source) : null
            const crop = fill.imageTransform
            return {
              ...fill,
              type: next.type,
              imageHash: next.imageHash,
              videoHash: next.videoHash,
              imageScaleMode: sameKind ? fill.imageScaleMode : next.imageScaleMode,
              imageTransform:
                sameKind && crop && oldSize ? reframe(crop, node, oldSize, asset) : undefined
            }
          })
        : replacement.fills
      const rename = node.type !== 'SLIDE' && mediaType({ name: node.name, type: '' })
      const bindings = { ...node.boundVariables }
      if (!previous) {
        for (const key of Object.keys(bindings)) if (key.startsWith('fills/')) delete bindings[key]
      }
      graph.updateNode(node.id, {
        fills,
        ...(!previous && { boundVariables: bindings, fillStyleId: null }),
        pluginData: adjustedMedia(replacement, node, previous),
        ...(rename && { name: asset.name })
      })
    }
  )
  editor.requestRender()
}

function adjustedMedia(replacement: ReturnType<typeof saveAsset>, previous: SceneNode, oldFill?: Fill) {
  const appearance = readMediaAppearance(previous,oldFill)
  const target = replacement.fills[0]
  const hash = target.videoHash ?? target.imageHash
  return withMediaAppearance(replacement,hash && appearance && readSlideMedia(replacement)?.kind !== 'audio' ?
    {...appearance,hash}:null)
}

/** The theme must not repaint an explicit image with a previous, bound flat color. */
function unbindBackground(node: SceneNode) {
  const boundVariables = {...node.boundVariables}
  for(const key of Object.keys(boundVariables)) if(key.startsWith('fills/')) delete boundVariables[key]
  return {boundVariables,fillStyleId:null}
}

export function changePlayback(
  editor: Editor,
  id: string,
  changes: Partial<SlideMedia>,
  fit?: 'FIT' | 'FILL' | Crop,
  poster?: Uint8Array
) {
  const node = editor.graph.getNode(id)
  if (!canEditMedia(editor, node) || !activeMediaTarget(editor, node)) return
  const original = readSlideMedia(node)
  if (!original) return
  const media = { ...original, ...changes }
  const crop = typeof fit === 'object'
  const label = crop ? messageStores.media.get().crop : messageStores.media.get().playback
  editor.recordEdit({ label, selection: 'keep', ownStep: crop }, () => {
    const update: Partial<SceneNode> = { pluginData: withSlideMedia(node, media) }
    if (fit || poster) {
      update.fills = node.fills.map((fill): Fill => {
        if (fill.videoHash !== original.hash) return fill
        const updated = { ...fill }
        if (crop) {
          updated.imageScaleMode = 'CROP'
          updated.imageTransform = { ...fit }
        } else if (fit) updated.imageScaleMode = fit
        if (poster) updated.imageHash = storePoster(editor.graph, poster)
        return updated
      })
    }
    editor.graph.updateNode(id, update)
  })
  editor.requestRender()
}

function backgroundSettings(settings: SlideMedia): SlideMedia {
  return { ...settings, controls: false, autoplay: true, muted: true, loop: true }
}

/** A background is a paint on the slide, so it remains behind absolutely every layer. */
export async function setMediaBackground(editor: Editor, slideId: string, file: File) {
  const { graph } = editor
  const slide = graph.getNode(slideId)
  if (slide?.type !== 'SLIDE' || !canEditMedia(editor, slide)) return
  const original = slide.fills
  const asset = await importAsset(editor, file)
  if (!asset) return
  if (asset.clip?.settings.kind === 'audio')
    throw new Error(messageStores.media.get().unsupportedClip)
  const current = graph.getNode(slideId)
  if (editor.graph !== graph || current?.fills !== original || !canEditMedia(editor, current))
    return
  if (asset.clip) asset.clip.settings = backgroundSettings(asset.clip.settings)
  const label = messageStores.media.get().setBackground
  editor.recordEdit({ label, selection: 'keep', ownStep: true }, () => {
    const next = saveAsset(graph, current, asset)
    const previous = current.fills.find(f=>f.visible && (f.type==='IMAGE'||f.type==='VIDEO'))
    const fills = previous ? [{...next.fills[0], filters:previous.filters, opacity:previous.opacity, imageRotation:previous.imageRotation, imageScaleMode:previous.imageScaleMode==='FIT'?'FIT' as const:'FILL' as const}] : next.fills
    graph.updateNode(slideId, { fills, ...unbindBackground(current), pluginData: adjustedMedia(next,current,previous) })
  })
  editor.requestRender()
}

/** Convert the selected layer in one undoable edit, keeping its trim, speed, and poster. */
export function useMediaAsBackground(editor: Editor, id: string) {
  const { graph } = editor
  const node = graph.getNode(id)
  if (
    node?.type !== 'RECTANGLE' ||
    !canEditMedia(editor, node) ||
    !editor.state.selectedIds.has(node.id) ||
    node.childIds.length
  )
    return
  const slide = graph.closest(id, (candidate) => candidate.type === 'SLIDE')
  const media = readSlideMedia(node)
  if (!slide || media?.kind === 'audio') return
  const paint = media
    ? node.fills.find((fill) => fill.videoHash === media.hash)
    : node.fills.find((fill) => fill.type === 'IMAGE' && fill.imageHash && fill.visible)
  if (!paint) return
  editor.recordEdit(
    { label: messageStores.media.get().setBackground, selection: 'restore', ownStep: true },
    () => {
      graph.updateNode(slide.id, {
        fills: [{ ...paint, imageScaleMode: 'FILL', visible: true }],
        ...unbindBackground(slide),
        pluginData: withMediaAppearance({pluginData:withSlideMedia(slide, media ? backgroundSettings(media) : null)},readMediaAppearance(node,paint))
      })
      graph.deleteNode(id)
      editor.select([slide.id])
    }
  )
  editor.requestRender()
}
