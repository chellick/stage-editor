import { toUint8Array } from 'js-base64'
import type PptxGenJS from 'pptxgenjs'

import type { Fill, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import {
  coverImageTransform,
  imageDataURL,
  imageHeader,
  videoAssetKey
} from '@open-pencil/scene-graph/images'
import type { MeshGradient } from '@open-pencil/scene-graph/mesh'
import { isDrawnPaint } from '@open-pencil/scene-graph/paints'
import type { Vector } from '@open-pencil/scene-graph/primitives'
import {
  readMediaAppearance,
  type MediaAppearance,
  readSlideMedia,
  type SlideMedia
} from '@open-pencil/scene-graph/slides'

import { nodeBox, type SlideBox, type PPTXGeometryContext } from './geometry'
import { pictureMesh } from './mesh'
import { visiblePicture } from './picture-crop'
import { effectiveRadius, transparency } from './style'
import type { Contour } from './vector'

export interface Clip {
  media: SlideMedia
  bytes: Uint8Array
}

export interface Picture {
  bytes: Uint8Array
  mime: string
  clip?: Clip
  crop?: Record<string, number>
  fill: Fill
  appearance: MediaAppearance | null
  cornerRatio: number
  fitRatio?: Vector
  emus: number
  mesh?: MeshGradient
}

export interface PowerPointSlide {
  pxPerInch?: number
  root: SceneNode
  groups: Map<string, SlideBox>
  objects: Map<string, { node: SceneNode; picture?: Picture; opacity: number; outline?: Contour[] }>
}

interface PictureContext extends PPTXGeometryContext {
  graph: SceneGraph
  slide: PptxGenJS.Slide
  page: PowerPointSlide
  stats: { editable: number }
}

/** Let the XML writer escape author names, also giving duplicate names a distinct
 * identity while connecting shapes to their media and animation timelines. */
export function objectName(
  page: PowerPointSlide,
  node: SceneNode,
  picture?: Picture,
  opacity = node.opacity,
  outline?: Contour[]
) {
  const name = 'Layer_' + String(page.objects.size + 1)
  page.objects.set(name, { node, picture, opacity, outline })
  return name
}

function crop(fill: Fill, node: SceneNode, width: number, height: number) {
  if (fill.imageScaleMode === 'FIT') return
  const transform =
    fill.imageScaleMode === 'CROP' && fill.imageTransform
      ? fill.imageTransform
      : coverImageTransform(node.width, node.height, width, height)
  const { m00, m11, m02, m12 } = transform
  const l = Math.round(m02 * 100000)
  const t = Math.round(m12 * 100000)
  const r = Math.round((1 - m02 - m00) * 100000)
  const b = Math.round((1 - m12 - m11) * 100000)
  if (l || t || r || b) return { l, t, r, b }
}

function fit(box: ReturnType<typeof nodeBox>, width: number, height: number) {
  const scale = Math.min(box.w / width, box.h / height)
  const w = width * scale
  const h = height * scale
  return { ...box, w, h, x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2 }
}

function ordinaryImage(node: SceneNode, fill: Fill) {
  return (
    ['RECTANGLE', 'FRAME', 'SLIDE'].includes(node.type) &&
    !node.strokes.some(isDrawnPaint) &&
    !node.independentCorners &&
    !fill.imageRotation &&
    fill.imageScaleMode !== 'TILE' &&
    !fill.imageTransform?.m01 &&
    !fill.imageTransform?.m10 &&
    (node.type === 'SLIDE' || !node.effects.some((effect) => effect.visible))
  )
}

/** A media part always needs a poster. Older files can contain clips without a
 * preview, so use a transparent pixel only when there is no still frame to keep. */
const CLEAR_POSTER = toUint8Array(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
)

async function pictureSource(ctx: PictureContext, node: SceneNode) {
  const fills = node.fills.filter(isDrawnPaint)
  const fill = fills[0]
  if (fills.length !== 1 || (fill.type !== 'IMAGE' && fill.type !== 'VIDEO')) return
  const media = readSlideMedia(node)
  const bytes = media && ctx.graph.images.get(videoAssetKey(media.hash))
  const clip = media && bytes ? { media, bytes } : undefined
  if (!clip && !ordinaryImage(node, fill)) return
  const mesh = clip ? undefined : await pictureMesh(ctx.graph, node, fill)
  const image = fill.imageHash ? ctx.graph.images.get(fill.imageHash) : undefined
  const original = mesh ? mesh.bytes : image
  const data = original ?? (clip ? CLEAR_POSTER : undefined)
  const header = data && imageHeader(data)
  if (
    !header ||
    !data ||
    (!clip && !['image/png', 'image/jpeg', 'image/gif'].includes(header.type))
  )
    return
  return { clip, fill, data, header, original, mesh: mesh?.mesh }
}
export async function addPicture(ctx: PictureContext, node: SceneNode, opacity: number) {
  const source = await pictureSource(ctx, node)
  if (!source) return false
  const { clip, fill, data, header, original } = source
  const { width, height } = header
  const bounds = nodeBox(ctx, node)
  const fitMode = fill.imageScaleMode === 'FIT' && !!original
  const fitted = fitMode ? fit(bounds, width, height) : bounds
  const visible = visiblePicture(
    ctx,
    node,
    fitted,
    original && !source.mesh ? crop(fill, node, width, height) : undefined
  )
  if (!visible) return true
  const { box } = visible
  const picture = {
    clip,
    mesh: visible.clipped ? undefined : source.mesh,
    fill: visible.clipped ? { ...fill, imageScaleMode: 'CROP' as const } : fill,
    appearance: readMediaAppearance(node, fill),
    emus: 914400 / ctx.pxPerInch,
    cornerRatio: Math.min(
      0.5,
      effectiveRadius(node) / Math.max(1, Math.min(node.width, node.height))
    ),
    fitRatio:
      fitMode && !visible.clipped ? { x: bounds.w / box.w, y: bounds.h / box.h } : undefined,
    bytes: data,
    mime: header.type,
    crop: visible.crop
  }
  ctx.slide.addImage({
    ...box,
    // Give the layout writer the bounds and a tiny placeholder. The package
    // writer attaches the original exactly once, even over hundreds of slides.
    data: imageDataURL(CLEAR_POSTER),
    objectName: objectName(ctx.page, node, picture),
    transparency: transparency(opacity * fill.opacity)
  })
  ctx.stats.editable++
  return true
}
