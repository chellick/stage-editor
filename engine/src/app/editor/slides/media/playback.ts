import { clamp } from 'es-toolkit/math'
import { shallowRef, type ShallowRef } from 'vue'

import type { Editor } from '@open-pencil/core'
import type { SkiaRenderer } from '@open-pencil/core/canvas'
import { mediaLayers } from '@open-pencil/core/present'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import { videoAssetKey } from '@open-pencil/scene-graph/images'
import type { Mat3 } from '@open-pencil/scene-graph/matrix'
import { readSlideMedia, type SlideMedia } from '@open-pencil/scene-graph/slides'
import { sleep } from '@open-pencil/std/timing'

import type { Crop } from './crop'

export interface MediaSurface {
  getRenderer: () => SkiaRenderer | null
  render: () => void
}

export interface MediaControls {
  id: string
  duration: number
  time: number
  playing: boolean
  ready: boolean
  failed: boolean
  seek: (time: number) => void
  inspect: (time: number) => void
  toggle: () => void
  crop: () => void
  cropping: boolean
  poster: () => Promise<Uint8Array | undefined>
}

/** The inspector drives the selected layer's own player. Never create a second audio source. */
const previews = new WeakMap<Editor, ShallowRef<MediaControls | null>>()
export function mediaControls(editor: Editor) {
  let controls = previews.get(editor)
  if (!controls) {
    controls = shallowRef<MediaControls | null>(null)
    previews.set(editor, controls)
  }
  return controls
}

interface MediaTrack {
  id: string
  name: string
  poster: string
  bytes?: Uint8Array
  width: number
  height: number
  transform: Mat3
  fit: boolean
  crop?: Crop
  radius: number
  background: boolean
}

export interface ClipTrack extends MediaTrack {
  settings: SlideMedia
}

export interface GifTrack extends MediaTrack {
  bytes: Uint8Array
}

export function mediaTracks(
  graph: SceneGraph,
  root: SceneNode,
  editorSelection: ReadonlySet<string> | null,
  faded?: ReadonlySet<string>
) {
  const clips: ClipTrack[] = []
  const gifs: GifTrack[] = []
  function base(node: SceneNode, poster: string, fit: boolean): MediaTrack {
    return {
      id: node.id,
      name: node.name,
      poster,
      fit,
      width: node.width,
      height: node.height,
      transform: getWorldMatrix(node, graph),
      background: node.type === 'SLIDE',
      radius: node.cornerRadius
    }
  }
  function isGIF(bytes: Uint8Array | undefined): bytes is Uint8Array {
    return !!bytes && bytes[0] === 71 && bytes[1] === 73 && bytes[2] === 70
  }
  function visible(node: SceneNode): boolean {
    let candidate: SceneNode | undefined = node
    const seen = new Set<string>()
    while (candidate && !seen.has(candidate.id)) {
      if (!candidate.visible || candidate.opacity <= 0 || faded?.has(candidate.id)) return false
      if (candidate.id === root.id) return true
      seen.add(candidate.id)
      candidate = candidate.parentId ? graph.getNode(candidate.parentId) : undefined
    }
    return false
  }
  for (const id of mediaLayers(graph, root.id)) {
    const node = graph.getNode(id)
    if (!node || !visible(node)) continue
    const media =
      !editorSelection || (editorSelection.size === 1 && editorSelection.has(node.id))
        ? readSlideMedia(node)
        : null
    for (const fill of node.fills) {
      if (!fill.visible || fill.opacity <= 0) continue
      const fit = fill.imageScaleMode === 'FIT'
      if (media && fill.type === 'VIDEO' && fill.videoHash === media.hash) {
        clips.push({
          ...base(node, fill.imageHash ?? media.hash, fit),
          crop: fill.imageScaleMode === 'CROP' ? fill.imageTransform : undefined,
          settings: media,
          bytes: graph.images.get(videoAssetKey(media.hash))
        })
        break
      }
      if (fill.type !== 'IMAGE' || !fill.imageHash) continue
      const bytes = graph.images.get(fill.imageHash)
      if (isGIF(bytes)) {
        gifs.push({ ...base(node, fill.imageHash, fit), bytes })
        break
      }
    }
  }
  return { clips, gifs }
}

/** Inputs from a restored file can describe a longer clip than the local decoder finds. */
export function playbackRange(media: SlideMedia, measured: number) {
  const duration = Number.isFinite(measured) && measured > 0 ? measured : media.duration
  const gap = Math.min(0.01, duration)
  const start = clamp(media.start, 0, duration - gap)
  const end = clamp(media.end || duration, start + gap, duration)
  return { duration, start, end }
}

export function trimChange(
  media: SlideMedia,
  measured: number,
  field: 'start' | 'end',
  value: number
) {
  const { duration, start, end } = playbackRange(media, measured)
  const gap = Math.min(0.05, duration)
  if (field === 'start') {
    return { duration, start: clamp(value, 0, Math.max(0, end - gap)), end: media.end ? end : 0 }
  }
  const next = clamp(value, Math.min(start + gap, duration), duration)
  return { duration, start, end: next >= duration ? 0 : next }
}

interface Source {
  ready: Promise<string>
  url?: string
  users: number
  stop: AbortController
}
const sources = new WeakMap<Uint8Array, Source>()
const retained = new WeakMap<Uint8Array, WeakRef<Blob>>()

// A URL backed by the user's original path stops working if the file is moved.
// Snapshot immutable clip bytes. Limit each synchronous copy, keep only weak
// references after deselection and never keep the entire .deck in a URL.
const BLOB_BLOCK = 4 * 1024 * 1024
async function clipBlob(bytes: Uint8Array, mime: string, signal: AbortSignal) {
  const cached = retained.get(bytes)?.deref()
  if (cached && cached.type === mime) return cached
  const parts: Blob[] = []
  let started = performance.now()
  for (let offset = 0; offset < bytes.length; offset += BLOB_BLOCK) {
    signal.throwIfAborted()
    const block = bytes.subarray(offset, offset + BLOB_BLOCK)
    const data =
      block.buffer instanceof ArrayBuffer
        ? new Uint8Array(block.buffer, block.byteOffset, block.byteLength)
        : block.slice()
    parts.push(new Blob([data]))
    if (performance.now() - started >= 6 && offset + BLOB_BLOCK < bytes.length) {
      const host: typeof globalThis & { scheduler?: { yield?: () => Promise<void> } } = globalThis
      await (host.scheduler?.yield?.() ?? sleep(0, signal))
      started = performance.now()
    }
  }
  const blob = new Blob(parts, { type: mime })
  retained.set(bytes, new WeakRef(blob))
  return blob
}

/** A player, its timeline and duplicate layers share one in-flight snapshot
 * and URL. Cancel construction when the last player goes away mid-copy. */
export function clipSource(bytes: Uint8Array, mime: string) {
  function create(): Source {
    const stop = new AbortController()
    const loading: Source = {
      stop,
      users: 0,
      ready: clipBlob(bytes, mime, stop.signal).then((blob) => {
        stop.signal.throwIfAborted()
        loading.url = URL.createObjectURL(blob)
        return loading.url
      })
    }
    sources.set(bytes, loading)
    return loading
  }
  const source = sources.get(bytes) ?? create()
  source.users++
  let released = false
  return {
    ready: source.ready,
    release() {
      if (released) return
      released = true
      if (--source.users > 0) return
      sources.delete(bytes)
      source.stop.abort()
      if (source.url) URL.revokeObjectURL(source.url)
    }
  }
}
