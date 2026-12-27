import type { Fill } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { computeImageHash, imageHeader, videoAssetKey } from '@open-pencil/scene-graph/images'
import { defaultSlideMedia, withSlideMedia, type SlideMedia } from '@open-pencil/scene-graph/slides'

import {
  attr,
  child,
  find,
  num,
  reference,
  yes,
  EXTRA,
  type Element,
  type Parent,
  type Part
} from '#core/io/formats/pptx/opc'

import { nonVisual, type SlideContext } from './context'

const MIMES = new Map(
  Object.entries({
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    mov: 'video/quicktime',
    webm: 'video/webm',
    ogv: 'video/ogg',
    wmv: 'video/x-ms-wmv',
    mp3: 'audio/mpeg',
    mpeg: 'audio/mpeg',
    ogg: 'audio/ogg',
    oga: 'audio/ogg',
    aiff: 'audio/aiff',
    m4a: 'audio/mp4',
    wav: 'audio/wav',
    wma: 'audio/x-ms-wma',
    aac: 'audio/aac',
    flac: 'audio/flac'
  })
)

function storeAsset(ctx: SlideContext, file: string | undefined, media = false) {
  if (!file || !file.startsWith('ppt/media/')) return
  const key = (media ? 'media:' : 'image:') + file
  let hash = ctx.assets.get(key)
  if (hash) return hash
  const bytes = ctx.archive.asset(file)
  if (!bytes?.length || (!media && !imageHeader(bytes))) return
  hash = computeImageHash(bytes)
  ctx.assets.set(key, hash)
  ctx.graph.images.set(media ? videoAssetKey(hash) : hash, bytes)
  return hash
}

export function picture(ctx: SlideContext, part: Part, blipFill: Parent): Fill | undefined {
  const blip = child(blipFill, 'blip')
  const file = part.rels.get(reference(blip, 'embed'))?.file
  const imageHash = storeAsset(ctx, file)
  if (!imageHash) return
  const fill: Fill = {
    ...colorToFill('#000000'),
    type: 'IMAGE',
    imageHash,
    imageScaleMode: child(blipFill, 'tile') ? 'TILE' : 'FILL',
    opacity: Math.max(0, Math.min(1, num(child(blip, 'alphaModFix'), 'amt', 100000) / 100000))
  }
  const src = child(blipFill, 'srcRect')
  const l = num(src, 'l') / 100000
  const t = num(src, 't') / 100000
  const w = 1 - l - num(src, 'r') / 100000
  const h = 1 - t - num(src, 'b') / 100000
  if (w > 0 && h > 0 && (l || t || w !== 1 || h !== 1)) {
    fill.imageScaleMode = 'CROP'
    fill.imageTransform = { m00: w, m01: 0, m02: l, m10: 0, m11: h, m12: t }
  }
  return fill
}

function playback(ctx: SlideContext, shape: Element, hash: string, file: string) {
  const nv = nonVisual(shape)
  const id = attr(child(nv, 'cNvPr'), 'id')
  const timing = ctx.timing.get(id)
  const props = shape.getElementsByTagNameNS(EXTRA, 'playback').item(0)
  const mime = MIMES.get(file.split('.').at(-1)?.toLowerCase() ?? '') ?? ''
  const audio = !!find(nv, 'audioFile') || mime.startsWith('audio/')
  const media: SlideMedia = { ...defaultSlideMedia(hash), kind: audio ? 'audio' : 'video', mime }
  const time = child(timing, 'cTn')
  media.loop = yes(props, 'loop', attr(time, 'repeatCount') === 'indefinite')
  media.autoplay = yes(props, 'autoplay', attr(find(time, 'cond'), 'delay') === '0')
  media.controls = yes(props, 'controls', true)
  media.muted = yes(props, 'muted', yes(timing, 'mute'))
  media.volume = Math.min(1, Math.max(0, num(props, 'volume', num(timing, 'vol', 100000) / 100000)))
  media.rate = Math.min(4, Math.max(0.25, num(props, 'rate', 1)))
  media.duration = Math.max(0, num(props, 'duration'))
  const start = Math.max(0, num(props, 'start', num(find(nv, 'trim'), 'st') / 1000))
  const end = num(props, 'end')
  if (!media.duration || start < media.duration) media.start = start
  if (end > media.start && (!media.duration || end <= media.duration)) media.end = end
  return {
    media,
    background: yes(props, 'background'),
    fit: yes(props, 'fit'),
    crop: yes(props, 'crop', true)
  }
}

/** Office stores both a legacy videoFile/audioFile link and a p14:media embed. Prefer
 * embedded media and retain the poster even if a linked external clip is unavailable. */
export function mediaPicture(ctx: SlideContext, part: Part, shape: Element) {
  const poster = picture(ctx, part, child(shape, 'blipFill'))
  const nv = nonVisual(shape)
  const embedded = reference(find(nv, 'media'), 'embed')
  const legacy = reference(find(nv, 'videoFile') ?? find(nv, 'audioFile'), 'link')
  const file = part.rels.get(embedded)?.file ?? part.rels.get(legacy)?.file
  const videoHash = storeAsset(ctx, file, true)
  if (!videoHash || !file) {
    if (!poster) return
    const saved = shape.getElementsByTagNameNS(EXTRA, 'picture').item(0)
    if (yes(saved, 'fit')) poster.imageScaleMode = 'FIT'
    else if (!yes(saved, 'crop', true) && poster.imageScaleMode === 'CROP')
      poster.imageScaleMode = 'FILL'
    return { fills: [poster], pluginData: [], background: yes(saved, 'background') }
  }
  const { media, background, fit, crop } = playback(ctx, shape, videoHash, file)
  const mode = crop && poster?.imageScaleMode === 'CROP' ? 'CROP' : 'FILL'
  const fill: Fill = {
    ...(poster ?? colorToFill('#151515')),
    type: 'VIDEO',
    videoHash,
    imageScaleMode: fit ? 'FIT' : mode
  }
  const pluginData = withSlideMedia(background ? ctx.slide : { pluginData: [] }, media)
  return { fills: [fill], pluginData, background }
}
