import type { SlideMedia } from '@open-pencil/scene-graph/slides'

import { add, attr, child, children, EXTENSION_ID, path, reference, REL, type Element } from './opc'
import { writePictureStyle } from './picture-format'
import type { Clip, Picture } from './pictures'

const MEDIA_REL = 'http://schemas.microsoft.com/office/2007/relationships/media'
const MEDIA_EXTENSION = '{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}'
const MIME_EXTENSIONS = new Map(
  Object.entries({
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/x-m4a': 'm4a',
    'audio/ogg': 'ogg',
    'audio/webm': 'webm',
    'audio/aac': 'aac',
    'audio/flac': 'flac',
    'audio/x-ms-wma': 'wma',
    'video/quicktime': 'mov',
    'video/webm': 'webm',
    'video/ogg': 'ogv',
    'video/mp4': 'mp4',
    'video/x-ms-wmv': 'wmv'
  })
)

export interface MediaPackage {
  posters: Map<Uint8Array, string>
  files: Record<string, Uint8Array>
  contentTypes: Element
  rels: Element
  nextId: number
}

export function additionalRelationships(rels: Element) {
  return (
    children(rels, 'Relationship').reduce(
      (max, item) => Math.max(max, Number(attr(item, 'Id').replace(/^rId/, '')) || 0),
      0
    ) + 1
  )
}

function replacePoster(doc: MediaPackage, pic: Element, picture: Picture) {
  const id = reference(path(pic, 'blipFill', 'blip'), 'embed')
  const link = children(doc.rels, 'Relationship').find((item) => attr(item, 'Id') === id)
  const name = attr(link, 'Target')
  if (!link || !name.startsWith('../media/'))
    throw new Error('Missing PowerPoint picture relationship')
  const placeholder = 'ppt/' + name.slice(3)
  Reflect.deleteProperty(doc.files, placeholder)
  let file = doc.posters.get(picture.bytes)
  if (!file) {
    const extension = picture.mime.split('/')[1].replace(/[^a-z0-9]/g, '')
    file = 'media/picture-' + String(doc.posters.size + 1) + '.' + extension
    doc.posters.set(picture.bytes, file)
    doc.files['ppt/' + file] = picture.bytes
    add(doc.contentTypes, 'Override', { PartName: '/ppt/' + file, ContentType: picture.mime })
  }
  link.setAttribute('Target', '../' + file)
}

function attachment(doc: MediaPackage, { media, bytes }: Clip) {
  const extension = MIME_EXTENSIONS.get(media.mime) ?? (media.kind === 'video' ? 'mp4' : 'mp3')
  const name = 'clip-' + media.hash + '.' + extension
  const key = 'ppt/media/' + name
  if (!doc.files[key]) {
    doc.files[key] = bytes
    const type = media.mime || (media.kind === 'video' ? 'video/mp4' : 'audio/mpeg')
    add(doc.contentTypes, 'Override', { PartName: '/' + key, ContentType: type })
  }
  const link = 'rId' + String(doc.nextId++)
  const embed = 'rId' + String(doc.nextId++)
  const Target = '../media/' + name
  add(doc.rels, 'Relationship', { Id: link, Type: REL + '/' + media.kind, Target })
  add(doc.rels, 'Relationship', { Id: embed, Type: MEDIA_REL, Target })
  return { link, embed }
}

function playback(ext: Element, media: SlideMedia) {
  const props = add(ext, 'sx:playback', {
    duration: media.duration,
    start: media.start,
    end: media.end,
    volume: media.volume,
    rate: media.rate,
    muted: Number(media.muted),
    loop: Number(media.loop),
    controls: Number(media.controls),
    autoplay: Number(media.autoplay)
  })
  return props
}

export function embedPicture(
  doc: MediaPackage,
  pic: Element,
  picture: Picture,
  background: boolean
) {
  replacePoster(doc, pic, picture)
  const blip = child(pic, 'blipFill')
  if (blip && picture.crop) {
    add(blip, 'a:srcRect', picture.crop)
    const stretch = child(blip, 'stretch')
    if (stretch) blip.appendChild(stretch)
  }
  const nv = path(pic, 'nvPicPr', 'nvPr')
  const name = path(pic, 'nvPicPr', 'cNvPr')
  if (!nv || !name) return
  const list = child(nv, 'extLst') ?? add(nv, 'p:extLst')
  const extra = add(list, 'p:ext', { uri: EXTENSION_ID })
  const clip = picture.clip
  const props = clip ? playback(extra, clip.media) : add(extra, 'sx:picture')
  props.setAttribute('background', String(Number(background)))
  props.setAttribute('fit', String(Number(picture.fill.imageScaleMode === 'FIT')))
  props.setAttribute('crop', String(Number(picture.fill.imageScaleMode === 'CROP')))
  writePictureStyle(pic, props, picture)
  if (!clip) return

  const { link, embed } = attachment(doc, clip)
  const { media } = clip
  add(name, 'a:hlinkClick', { 'r:id': '', action: 'ppaction://media' })
  add(nv, media.kind === 'audio' ? 'a:audioFile' : 'a:videoFile', { 'r:link': link })
  nv.appendChild(list)
  const native = add(list, 'p:ext', { uri: MEDIA_EXTENSION })
  const asset = add(native, 'p14:media', { 'r:embed': embed })
  const trimEnd = media.end > 0 ? Math.max(0, media.duration - media.end) : 0
  if (media.start || trimEnd)
    add(asset, 'p14:trim', { st: Math.round(media.start * 1000), end: Math.round(trimEnd * 1000) })
}
