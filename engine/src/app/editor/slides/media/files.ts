import { bytesToHex } from '@noble/hashes/utils.js'

import {
  computeImageHash,
  imageHeader,
  IMPORTABLE_RASTER_TYPES
} from '@open-pencil/scene-graph/images'
import type { Size } from '@open-pencil/scene-graph/primitives'
import { defaultSlideMedia, type SlideMedia } from '@open-pencil/scene-graph/slides'
import { DEADLINE_MS, withDeadline } from '@open-pencil/std/timing'
import { messageStores } from '@open-pencil/vue/i18n'

import type { ArchiveClip } from './chunks'

const MEDIA_FORMATS: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mkv: 'video/x-matroska',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  flac: 'audio/flac',
  aac: 'audio/aac'
}

export const MEDIA_ACCEPT = [
  'video/*',
  'audio/*',
  ...Object.keys(MEDIA_FORMATS).map((ext) => '.' + ext)
].join(',')

export const BACKGROUND_MEDIA_ACCEPT = [
  ...IMPORTABLE_RASTER_TYPES,
  'video/*',
  ...Object.keys(MEDIA_FORMATS)
    .filter((ext) => MEDIA_FORMATS[ext].startsWith('video/'))
    .map((ext) => '.' + ext)
].join(',')

export function mediaType(file: Pick<File, 'name' | 'type'>): string | undefined {
  const mime = file.type.split(';')[0].trim().toLowerCase()
  if (/^(audio|video)\/[a-z0-9.+-]{1,60}$/.test(mime)) return mime
  const extension = file.name.split('.').at(-1)?.toLowerCase() ?? ''
  return Object.hasOwn(MEDIA_FORMATS, extension) ? MEDIA_FORMATS[extension] : undefined
}

export interface PreparedMedia extends Size {
  name: string
  poster: Uint8Array
  clip?: { bytes: Uint8Array; settings: SlideMedia }
}

const POSTER_EDGE = 1920
const AUDIO_SIZE = { width: 420, height: 84 }

export function formatTime(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0')
}

function failed(): Error {
  return new Error(messageStores.media.get().unsupportedClip)
}

function posterCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw failed()
  return context
}

async function encodedPoster(ctx: CanvasRenderingContext2D, type: 'image/png' | 'image/jpeg') {
  const blob = await new Promise<Blob | null>((resolve) => {
    ctx.canvas.toBlob(resolve, type, 0.94)
  })
  if (!blob) throw failed()
  return new Uint8Array(await blob.arrayBuffer())
}

/** A real frame, also used to choose a custom poster from the editor's playhead. */
export async function videoPoster(element: HTMLVideoElement) {
  const { videoWidth: width, videoHeight: height } = element
  if (!(width > 0 && height > 0) || element.readyState < element.HAVE_CURRENT_DATA) throw failed()
  const scale = Math.min(1, POSTER_EDGE / Math.max(width, height))
  const ctx = posterCanvas(
    Math.max(1, Math.round(width * scale)),
    Math.max(1, Math.round(height * scale))
  )
  ctx.drawImage(element, 0, 0, ctx.canvas.width, ctx.canvas.height)
  return encodedPoster(ctx, 'image/jpeg')
}

/** Audio stays a selectable layer on the slide even when its controls are hidden. */
function audioPoster(name: string, duration: number) {
  const { width, height } = AUDIO_SIZE
  const ctx = posterCanvas(width * 2, height * 2)
  ctx.scale(2, 2)
  ctx.fillStyle = '#202027'
  ctx.beginPath()
  ctx.roundRect(0, 0, width, height, 16)
  ctx.fill()
  ctx.strokeStyle = '#f48451'
  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  for (const [i, size] of [5, 11, 18, 8, 13, 5].entries()) {
    ctx.beginPath()
    ctx.moveTo(24 + i * 7, height / 2 - size)
    ctx.lineTo(24 + i * 7, height / 2 + size)
    ctx.stroke()
  }
  ctx.fillStyle = '#ffffff'
  ctx.font = '600 17px sans-serif'
  ctx.fillText(name, 86, 39, width - 112)
  ctx.fillStyle = '#b7b7c1'
  ctx.font = '14px sans-serif'
  ctx.fillText(formatTime(duration), 86, 60)
  return encodedPoster(ctx, 'image/png')
}

export function waitForMediaFrame(
  element: HTMLMediaElement,
  event: 'loadedmetadata' | 'loadeddata' | 'seeked',
  signal: AbortSignal
) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const done = () => {
      element.removeEventListener(event, ready)
      element.removeEventListener('error', error)
      signal.removeEventListener('abort', error)
    }
    const ready = () => {
      done()
      resolve()
    }
    const error = () => {
      done()
      reject(failed())
    }
    element.addEventListener(event, ready)
    element.addEventListener('error', error)
    signal.addEventListener('abort', error)
  })
}

export async function seekMedia(element: HTMLMediaElement, time: number, signal: AbortSignal) {
  const moved = waitForMediaFrame(element, 'seeked', signal)
  element.currentTime = time
  await moved
}

async function probe(url: string, kind: SlideMedia['kind'], name: string, signal: AbortSignal) {
  const element = document.createElement(kind)
  element.muted = true
  element.preload = 'auto'
  if (element instanceof HTMLVideoElement) element.playsInline = true
  try {
    const ready = waitForMediaFrame(element, 'loadeddata', signal)
    element.src = url
    await ready
    // Browser-recorded WebM often omits duration from its header. A seek through the
    // local file discovers its last timestamp without playing it in real time.
    if (!Number.isFinite(element.duration)) {
      await seekMedia(element, Number.MAX_SAFE_INTEGER, signal)
      await seekMedia(element, 0, signal)
    }
    const duration = element.duration
    if (!Number.isFinite(duration) || duration <= 0) throw failed()
    if (element instanceof HTMLVideoElement) {
      return {
        duration,
        width: element.videoWidth,
        height: element.videoHeight,
        poster: await videoPoster(element)
      }
    }
    return { duration, ...AUDIO_SIZE, poster: await audioPoster(name, duration) }
  } finally {
    element.removeAttribute('src')
    element.load()
  }
}

async function readSmallClip(file: File): Promise<ArchiveClip> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const hash = globalThis.crypto?.subtle
    ? bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-1', bytes)))
    : computeImageHash(bytes)
  return { bytes, hash }
}

export async function prepareMedia(
  file: File,
  ingest: () => Promise<ArchiveClip> = () => readSmallClip(file),
  cancel?: AbortSignal
): Promise<PreparedMedia> {
  const mime = mediaType(file)
  const name = file.name || 'Media'
  if (!mime) {
    const poster = new Uint8Array(await file.arrayBuffer())
    const header = imageHeader(poster)
    if (!header) throw failed()
    return { name, poster, width: header.width, height: header.height }
  }
  const kind = mime.startsWith('audio/') ? 'audio' : 'video'
  const url = URL.createObjectURL(file)
  try {
    const { duration, poster, width, height } = await withDeadline(
      DEADLINE_MS.slowRequest,
      (signal) => probe(url, kind, name, signal),
      cancel
    )
    const { bytes, hash } = await ingest()
    cancel?.throwIfAborted()
    const settings = { ...defaultSlideMedia(hash), duration, kind, mime } satisfies SlideMedia
    return { name, width, height, poster, clip: { bytes, settings } }
  } finally {
    URL.revokeObjectURL(url)
  }
}
