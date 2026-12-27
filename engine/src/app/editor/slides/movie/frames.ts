import type { SkiaRenderer } from '@open-pencil/core/canvas'
import { mediaFrameKey } from '@open-pencil/scene-graph/images'

import { seekMedia, waitForMediaFrame } from '@/app/editor/slides/media/files'
import { clipSource, playbackRange, type GifTrack } from '@/app/editor/slides/media/playback'

import type { ClipCue, MovieSlide } from './schedule'

// An unreadable clip should fail the export instead of stalling it indefinitely.
const LOAD_TIMEOUT_MS = 20000
const SEEK_TIMEOUT_MS = 12000

interface Source {
  update: (time: number) => void | Promise<void>
  dispose: () => void
}
async function clip(renderer: SkiaRenderer, cue: ClipCue, signal: AbortSignal): Promise<Source> {
  const { track } = cue
  const { bytes, settings, id, poster } = track
  if (!bytes) throw new Error('Missing media asset')
  const key = mediaFrameKey(id, poster)
  const src = clipSource(bytes, settings.mime)
  const video = document.createElement('video')
  video.muted = true
  video.preload = 'auto'
  const canvas = document.createElement('canvas')
  const dispose = () => {
    video.removeAttribute('src')
    video.load()
    src.release()
    renderer.setLiveImage(key, null, [id])
    canvas.width = 0
    canvas.height = 0
  }
  try {
    const url = await src.ready
    signal.throwIfAborted()
    const ready = waitForMediaFrame(
      video,
      'loadeddata',
      AbortSignal.any([signal, AbortSignal.timeout(LOAD_TIMEOUT_MS)])
    )
    video.src = url
    await ready
    const range = playbackRange(settings, video.duration)
    const length = range.end - range.start
    const ratio = Math.min(
      1,
      Math.max(renderer.viewportWidth, renderer.viewportHeight) /
        Math.max(video.videoWidth, video.videoHeight)
    )
    const width = (canvas.width = Math.max(1, Math.round(video.videoWidth * ratio)))
    const height = (canvas.height = Math.max(1, Math.round(video.videoHeight * ratio)))
    const context = canvas.getContext('2d', { alpha: true, willReadFrequently: true })
    if (!context) throw new Error('Movie canvas unavailable')
    const ck = renderer.ck
    const info = {
      width,
      height,
      colorSpace: ck.ColorSpace.SRGB,
      colorType: ck.ColorType.RGBA_8888,
      alphaType: ck.AlphaType.Unpremul
    }
    let last = -1
    async function update(time: number) {
      if (time < cue.start || time > cue.end) return
      const play = (time - cue.start) * settings.rate
      const offset =
        range.start + Math.max(0, Math.min(length - 0.001, settings.loop ? play % length : play))
      if (offset === last) return
      if (Math.abs(video.currentTime - offset) > 0.0001)
        await seekMedia(
          video,
          offset,
          AbortSignal.any([signal, AbortSignal.timeout(SEEK_TIMEOUT_MS)])
        )
      signal.throwIfAborted()
      // A transparent movie must not retain pixels from the preceding frame.
      context?.clearRect(0, 0, width, height)
      context?.drawImage(video, 0, 0, width, height)
      const data = context?.getImageData(0, 0, width, height).data
      if (!data) throw new Error('Missing decoded video frame')
      const image = ck.MakeImage(info, new Uint8Array(data.buffer), width * 4)
      if (!image) throw new Error('Could not render a video frame')
      renderer.setAnimatedFrame(key, image, id)
      last = offset
    }
    return { update, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}

function gif(renderer: SkiaRenderer, track: GifTrack): Source | null {
  const image = renderer.ck.MakeAnimatedImageFromEncoded(track.bytes)
  if (!image) return null
  const { id, poster } = track
  const key = mediaFrameKey(id, poster)
  let at = 0
  let loops = 0
  return {
    update(time) {
      if (time < at) return
      while (time >= at) {
        const duration = Math.max(16, image.currentFrameDuration()) / 1000
        if (at + duration > time) {
          const frame = image.makeImageAtCurrentFrame()
          if (frame) renderer.setAnimatedFrame(key, frame, id)
          return
        }
        at += duration
        if (image.decodeNextFrame() < 0) {
          if (image.getRepetitionCount() >= 0 && loops++ >= image.getRepetitionCount()) {
            at = Infinity
            return
          }
          image.reset()
        }
      }
    },
    dispose() {
      renderer.setLiveImage(key, null, [id])
      image.delete()
    }
  }
}

export async function slideMedia(renderer: SkiaRenderer, slide: MovieSlide, signal: AbortSignal) {
  const sources: Source[] = []
  function dispose() {
    for (const source of sources) source.dispose()
  }
  try {
    for (const cue of slide.clips) {
      if (cue.track.settings.kind === 'video' && cue.start < cue.end)
        sources.push(await clip(renderer, cue, signal))
    }
    for (const track of slide.gifs) {
      const source = gif(renderer, track)
      if (source) sources.push(source)
    }
  } catch (error) {
    dispose()
    throw error
  }
  return {
    update: (time: number) => Promise.all(sources.map((source) => source.update(time))),
    dispose
  }
}
