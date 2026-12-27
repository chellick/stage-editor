import type { SkiaRenderer } from '@open-pencil/core/canvas'
import {
  exportBounds,
  renderNodesToImage,
  textRangeRects
} from '@open-pencil/core/io/formats/raster'
import type { HyperlinkTarget, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { getAxisAlignedWorldBounds, getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import {
  intersectVisualBounds,
  rectToVisualBounds,
  visualBoundsToRect
} from '@open-pencil/scene-graph/geometry'
import { imageMimeType } from '@open-pencil/scene-graph/images'
import Matrix from '@open-pencil/scene-graph/matrix'
import { clipsChildren } from '@open-pencil/scene-graph/node-defaults'
import type { Rect } from '@open-pencil/scene-graph/primitives'
import { noteBlocks, readLayerLink, readPrototype } from '@open-pencil/scene-graph/slides'

import { interactionLayout, LIVE_COLORS, readInteraction } from '@/app/editor/slides/live'
import { mediaTracks } from '@/app/editor/slides/media/playback'
import { prototypeClip } from '@/app/editor/slides/prototype/geometry'

import { movingPaint } from './appearance'
import type { Assets } from './assets'
import type { OfflineSlide, SceneItem } from './schema'
import { builds, timing } from './timing'

interface Capture {
  assets: Assets
  graph: SceneGraph
  pageId: string
  slide: SceneNode
  renderer: SkiaRenderer
  ids: string[]
}

interface Context {
  groups: number[]
  opacity: number
  clip: Rect
}

function intersect(a: Rect, b: Rect) {
  const overlap = intersectVisualBounds(rectToVisualBounds(a), rectToVisualBounds(b))
  return overlap ? visualBoundsToRect(overlap) : null
}

function shape(ctx: Capture, node: SceneNode, state: Context, rect?: Rect) {
  const origin = getAxisAlignedWorldBounds(ctx.slide, ctx.graph)
  const base = Matrix.translated(-origin.x, -origin.y)
  const local = Matrix.translated(rect?.x ?? 0, rect?.y ?? 0)
  const [a, c, x, b, d, y] = Matrix.multiply(base, getWorldMatrix(node, ctx.graph), local)
  const { width, height } = rect ?? node
  return {
    groups: state.groups,
    opacity: state.opacity * node.opacity,
    box: { x: 0, y: 0, width, height },
    matrix: [a, b, c, d, x, y],
    radius: node.cornerRadius,
    clip: { ...state.clip, x: state.clip.x - origin.x, y: state.clip.y - origin.y }
  }
}

function resolveLink(ctx: Capture, link: HyperlinkTarget) {
  if (link.type === 'URL')
    return /^(?:https?:\/\/|mailto:)/i.test(link.value) ? link.value : undefined
  const target = ctx.graph.closest(link.value, (node) => node.type === 'SLIDE')
  const index = target ? ctx.ids.indexOf(target.id) : -1
  return index < 0 ? undefined : index
}

function layerLink(ctx: Capture, node: SceneNode, state: Context): SceneItem | undefined {
  const link = readLayerLink(node)
  if (!link) return
  const target = resolveLink(ctx, link)
  if (target !== undefined)
    return { ...shape(ctx, node, state), kind: 'link', target, label: node.name }
}

function links(ctx: Capture, node: SceneNode, state: Context): SceneItem[] {
  const output: SceneItem[] = []
  for (const run of node.styleRuns) {
    const link = run.style.hyperlink
    if (!link) continue
    const target = resolveLink(ctx, link)
    if (target === undefined) continue
    const label = node.text.slice(run.start, run.start + run.length)
    const range = { start: run.start, end: run.start + run.length }
    for (const rect of textRangeRects(ctx.renderer, node, range)) {
      output.push({ ...shape(ctx, node, state, rect), kind: 'link', target, label })
    }
  }
  return output
}

function interactive(ctx: Capture, animated: ReadonlyMap<string, number>) {
  const { graph, slide, assets } = ctx
  const tracks = mediaTracks(graph, slide, null)
  const clips = new Map(tracks.clips.map((media) => [media.id, media]))
  const gifs = new Map(tracks.gifs.map((gif) => [gif.id, gif]))
  function special(node: SceneNode) {
    return (
      clips.has(node.id) ||
      gifs.has(node.id) ||
      !!readInteraction(node) ||
      !!readPrototype(node) ||
      !!readLayerLink(node) ||
      node.styleRuns.some((run) => run.style.hyperlink)
    )
  }
  function item(node: SceneNode, state: Context): SceneItem | undefined {
    const clip = clips.get(node.id)
    const gif = gifs.get(node.id)
    const data = readInteraction(node)
    const bounds = shape(ctx, node, state)
    if (clip?.bytes) {
      const { settings, fit, bytes } = clip
      const still = graph.images.get(clip.poster)
      const mime = settings.mime || (settings.kind === 'audio' ? 'audio/mpeg' : 'video/mp4')
      return {
        ...bounds,
        kind: settings.kind,
        settings,
        ...movingPaint(graph, node, settings.hash, bounds.opacity),
        fit,
        asset: assets.add(bytes, mime, settings.hash),
        poster: still ? assets.add(still, imageMimeType(still), clip.poster) : undefined
      }
    }
    if (gif)
      return {
        ...bounds,
        kind: 'gif',
        ...movingPaint(graph, node, gif.poster, bounds.opacity),
        asset: assets.add(gif.bytes, 'image/gif', gif.poster),
        fit: gif.fit
      }
    const snapshot = readPrototype(node)
    if (snapshot) {
      const polygon = prototypeClip(graph, node, animated)
      if (!polygon.length) return
      const images: Record<string, number> = {}
      for (const frame of snapshot.frames) {
        for(const hash of [frame.image,...(frame.layers??[]).map(layer=>layer.image)]){
          if(!hash||images[hash]!==undefined)continue
          const bytes=graph.images.get(hash)
          if(!bytes)return
          images[hash]=assets.add(bytes,'image/png',hash)
        }
      }
      return {
        ...bounds,
        kind: 'prototype',
        data: snapshot,
        assets: images,
        polygon
      }
    }
    if (data) {
      const destinations =
        data.kind === 'prototype'
          ? data.choices.map((id) => ctx.ids.indexOf(id)).filter((index) => index >= 0)
          : []
      const activity = data.kind === 'prototype' ? { ...data, choices: [] } : data
      const layout = interactionLayout(data, node)
      const colors = data.kind === 'poll' ? LIVE_COLORS : []
      return { ...bounds, kind: 'live', activity, destinations, layout, colors }
    }
  }
  return { special, item }
}

/** Preserve natural layer order: a foreground label remains above a movie, an
 * animated group carries the links and media in it, and adjacent static siblings
 * share a single transparent picture. Only the private export graph is touched. */
export async function capture(ctx: Capture, includeNotes: boolean): Promise<OfflineSlide> {
  const { slide, renderer, assets, graph, pageId } = ctx
  const origin = getAxisAlignedWorldBounds(slide, graph)
  const { width, height } = slide
  const { groups, steps } = builds(graph, slide)
  const output: OfflineSlide = { width, height, items: [], build: steps }
  if (includeNotes && slide.slide?.notes) {
    output.notes = slide.slide.notes
    if (slide.slide.notesFormat)
      output.notesBlocks = noteBlocks(slide.slide.notes, slide.slide.notesFormat)
  }
  const live = interactive(ctx, groups)
  const separate = new Set<string>()
  function scan(node: SceneNode) {
    if (!node.visible || node.opacity <= 0) return
    for (const child of graph.getChildren(node.id)) scan(child)
    if (groups.has(node.id) || live.special(node) || node.childIds.some((id) => separate.has(id)))
      separate.add(node.id)
  }
  scan(slide)
  const scale = Math.min(2, 2400 / Math.max(1, width), 1800 / Math.max(1, height))
  function raster(ids: string[], state: Context) {
    if (!ids.length) return
    const bounds = exportBounds(graph, ids)
    if (!bounds) return
    const absolute = visualBoundsToRect(bounds)
    if (!intersect(absolute, state.clip) || absolute.width <= 0 || absolute.height <= 0) return
    const factor = Math.min(scale, 4096 / Math.max(absolute.width, absolute.height))
    const bytes = renderNodesToImage(renderer.ck, renderer, graph, pageId, ids, {
      format: 'PNG',
      scale: factor
    })
    if (!bytes) throw new Error('Could not render a slide layer')
    output.items.push({
      groups: state.groups,
      opacity: state.opacity,
      kind: 'image',
      clip: { ...state.clip, x: state.clip.x - origin.x, y: state.clip.y - origin.y },
      asset: assets.add(bytes, 'image/png'),
      box: { ...absolute, x: absolute.x - origin.x, y: absolute.y - origin.y }
    })
  }
  function paint(node: SceneNode, state: Context) {
    const original = node.childIds
    if (!original.length) {
      raster([node.id], state)
      return
    }
    if (node.type !== 'SLIDE' && !node.fills.length && !node.strokes.length && !node.effects.length)
      return
    node.childIds = []
    try {
      raster([node.id], state)
    } finally {
      node.childIds = original
    }
  }
  function visit(node: SceneNode, parent: Context) {
    const id = groups.get(node.id)
    const state = id === undefined ? parent : { ...parent, groups: [...parent.groups, id] }
    const clipped = clipsChildren(node)
      ? intersect(parent.clip, getAxisAlignedWorldBounds(node, graph))
      : parent.clip
    if (!clipped) return
    const item = intersect(parent.clip, getAxisAlignedWorldBounds(node, graph))
      ? live.item(node, state)
      : undefined
    if (item) output.items.push(item)
    else paint(node, state)
    if (item?.kind === 'live' || item?.kind === 'prototype') return
    const action = !item || item.kind === 'gif' ? layerLink(ctx, node, state) : undefined
    if (action) output.items.push(action)
    if (node.type === 'TEXT') for (const link of links(ctx, node, state)) output.items.push(link)
    const inside = { groups: state.groups, opacity: state.opacity * node.opacity, clip: clipped }
    let pending: string[] = []
    for (const child of graph.getChildren(node.id)) {
      if (!child.visible || child.opacity <= 0) continue
      if (separate.has(child.id)) {
        raster(pending, inside)
        pending = []
        visit(child, inside)
      } else pending.push(child.id)
    }
    raster(pending, inside)
  }
  const state = { groups: [], opacity: 1, clip: origin }
  if (separate.size) visit(slide, state)
  else raster([slide.id], state)
  await timing(ctx, output, ctx.ids.at(-1) !== slide.id)
  return output
}
