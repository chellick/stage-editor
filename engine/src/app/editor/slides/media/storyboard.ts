import type { SlideMedia } from '@open-pencil/scene-graph/slides'
import { DEADLINE_MS, withDeadline } from '@open-pencil/std/timing'

import { seekMedia, waitForMediaFrame } from './files'
import { clipSource } from './playback'

const COUNT = 6
const WIDTH = 112
const HEIGHT = 76
const MAX_AUDIO_BYTES = 32 * 1024 * 1024

/** Thumbnails remain only as long as their original file. Duplicates reuse the
 * same six frames, even after changing trim points or choosing a new poster. */
const strips = new WeakMap<Uint8Array, WeakRef<HTMLCanvasElement>>()

async function filmstrip(
  ctx: CanvasRenderingContext2D,
  bytes: Uint8Array,
  mime: string,
  signal: AbortSignal
) {
  const media = document.createElement('video')
  media.preload = 'metadata'
  media.muted = true
  media.playsInline = true
  const src = clipSource(bytes, mime)
  try {
    const url = await src.ready
    signal.throwIfAborted()
    const ready = waitForMediaFrame(media, 'loadedmetadata', signal)
    media.src = url
    await ready
    const { videoWidth: w, videoHeight: h, duration } = media
    if (!w || !h || !Number.isFinite(duration) || duration <= 0) return false
    const factor = Math.max(WIDTH / w, HEIGHT / h)
    const sw = WIDTH / factor,
      sh = HEIGHT / factor
    for (let i = 0; i < COUNT; i++) {
      signal.throwIfAborted()
      await seekMedia(media, ((i + 0.5) / COUNT) * duration, signal)
      if (media.readyState < media.HAVE_CURRENT_DATA) return false
      ctx.drawImage(media, (w - sw) / 2, (h - sh) / 2, sw, sh, i * WIDTH, 0, WIDTH, HEIGHT)
    }
    return true
  } finally {
    media.removeAttribute('src')
    media.load()
    src.release()
  }
}

async function waveform(
  ctx: CanvasRenderingContext2D,
  bytes: Uint8Array,
  seconds: number,
  signal: AbortSignal
) {
  // decodeAudioData needs its own buffer. Keep full decodes off very long
  // recordings; the trim ruler and exact numeric controls remain available.
  if (bytes.length > MAX_AUDIO_BYTES || seconds > 600 || !globalThis.OfflineAudioContext)
    return false
  const decoder = new OfflineAudioContext(1, 1, 8000)
  const audio = await decoder.decodeAudioData(bytes.slice().buffer)
  signal.throwIfAborted()
  const samples = audio.getChannelData(0)
  const bars = 112
  const step = Math.max(1, Math.floor(samples.length / bars))
  const peaks: number[] = []
  let peak = 0.01
  for (let i = 0; i < bars; i++) {
    let value = 0
    const last = Math.min((i + 1) * step, samples.length)
    for (let pos = i * step; pos < last; pos++) value = Math.max(value, Math.abs(samples[pos]))
    peaks.push(value)
    peak = Math.max(peak, value)
  }
  ctx.fillStyle = '#ff7e45'
  for (const [index, value] of peaks.entries()) {
    const height = Math.max(2, (value / peak) * (HEIGHT - 8))
    ctx.fillRect(index * 6 + 1, (HEIGHT - height) / 2, 4, height)
  }
  return true
}

export async function storyboard(bytes: Uint8Array, media: SlideMedia, signal: AbortSignal) {
  const cached = strips.get(bytes)?.deref()
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH * COUNT
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const ready = await withDeadline(
    DEADLINE_MS.slowRequest,
    (limited) =>
      media.kind === 'video'
        ? filmstrip(ctx, bytes, media.mime, limited)
        : waveform(ctx, bytes, media.duration, limited),
    signal
  )
  if (!ready || signal.aborted) return
  strips.set(bytes, new WeakRef(canvas))
  return canvas
}
