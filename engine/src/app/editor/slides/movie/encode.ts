import { createOffscreenRenderer, type SkiaRenderer } from '@open-pencil/core/canvas'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { drawPresentation } from '@open-pencil/core/present'
import type { SceneGraph } from '@open-pencil/scene-graph'
import { animatesUnder } from '@open-pencil/scene-graph/motion'

import { slideMedia } from './frames'
import { movieWriter, SAMPLE_RATE, type MovieFormat, type WriteMovie } from './mp4'
import { moviePlayer, type MoviePlan, type MovieOptions } from './schedule'
import { pcmBlock, soundtrack } from './sound'

// The desktop runtime supports WebCodecs. Other browsers can still open and edit a deck.
function mediaCodecs(sound: boolean) {
  const {
    VideoEncoder: Video,
    VideoFrame: Picture,
    AudioEncoder: Audio,
    AudioData: Samples
  } = globalThis
  if (!Video || !Picture || (sound && (!Audio || !Samples)))
    throw new DOMException('WebCodecs unavailable', 'NotSupportedError')
  return { Video, Picture, Audio, Samples }
}
const BACKPRESSURE_MS = 2
type Writer = ReturnType<typeof movieWriter>
interface Session {
  renderer: SkiaRenderer
  graph: SceneGraph
  page: string
  plan: MoviePlan
  options: MovieOptions
  signal: AbortSignal
  writer: Writer
  progress: (amount: number) => void
}

function encoders(format: MovieFormat, writer: Writer, includeAudio: boolean) {
  const { width, height, fps } = format
  let fault: Error | undefined
  let count = 0
  const error = (reason: unknown) => {
    fault = reason instanceof Error ? reason : new Error('Encoder failure')
  }
  function check() {
    if (fault) throw fault
  }
  const api = mediaCodecs(includeAudio)
  const video = new api.Video({
    error,
    output: (chunk, meta) => {
      try {
        writer.video(chunk, meta?.decoderConfig?.description)
        count++
      } catch (cause) {
        error(cause)
      }
    }
  })
  const audio = includeAudio
    ? new api.Audio({
        error,
        output: (chunk, meta) => {
          try {
            writer.audio(chunk, meta?.decoderConfig?.description)
          } catch (cause) {
            error(cause)
          }
        }
      })
    : null
  function configure() {
    video.configure({
      codec: 'avc1.420029',
      avc: { format: 'avc' },
      width,
      height,
      framerate: fps,
      bitrate: Math.max(1800000, Math.round(width * height * fps * 0.16)),
      latencyMode: 'realtime',
      contentHint: 'detail'
    })
    audio?.configure({
      codec: 'mp4a.40.2',
      sampleRate: SAMPLE_RATE,
      numberOfChannels: 2,
      bitrate: 192000,
      aac: { format: 'aac' }
    })
  }
  function close() {
    if (video.state !== 'closed') video.close()
    if (audio && audio.state !== 'closed') audio.close()
  }
  async function drain(signal: AbortSignal) {
    check()
    const full = () => video.encodeQueueSize > 3 || (audio?.encodeQueueSize ?? 0) > 8
    while (full()) {
      signal.throwIfAborted()
      await new Promise<void>((resolve) => {
        setTimeout(resolve, BACKPRESSURE_MS)
      })
      check()
    }
    await writer.drain()
  }
  async function flush(frames: number) {
    await Promise.all([video.flush(), audio?.flush()])
    check()
    if (count !== frames) throw new Error('Encoder dropped frames')
    await writer.finish()
  }
  return { video, audio, api, configure, drain, flush, close }
}

async function render({ renderer, graph, page, plan, options, signal, writer, progress }: Session) {
  const { width, height, fps } = plan.format
  const sound = options.audio || !!options.narration
  const codecs = encoders(plan.format, writer, sound)
  const { video, audio } = codecs
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  let frame = 0
  let sample = 0
  let lastYield = performance.now()
  try {
    codecs.configure()
    const sounds = sound ? await soundtrack(plan, options, signal) : null
    const surface = renderer.ck.MakeSWCanvasSurface(canvas)
    if (!surface) throw new Error('Movie surface unavailable')
    renderer.replaceSurface(surface)
    renderer.viewportWidth = width
    renderer.viewportHeight = height
    renderer.dpr = 1
    const time = (frame: number) => Math.round((frame * 1e6) / fps)
    for (const [index, slide] of plan.slides.entries()) {
      signal.throwIfAborted()
      await renderer.prepareForExport(graph, page, slide.next ? [slide.id, slide.next] : [slide.id])
      const player = moviePlayer(graph, slide)
      const media = await slideMedia(renderer, slide, signal)
      try {
        const mix = await sounds?.(slide)
        const end = plan.slides[index + 1]?.start ?? plan.seconds
        const last = Math.min(plan.frames, Math.ceil(end * fps - 1e-8))
        const dynamic = Boolean(
          slide.clips.length ||
          slide.gifs.length ||
          slide.clicks.length ||
          slide.transition ||
          animatesUnder(graph, slide.id)
        )
        let drawn = false
        for (; frame < last; frame++) {
          signal.throwIfAborted()
          const local = Math.max(0, frame / fps - slide.start)
          if (!drawn || dynamic) {
            await media.update(local)
            const scene = player(local)
            drawPresentation(renderer, graph, scene)
            drawn = scene.layers.size === 0
          }
          const image = new codecs.api.Picture(canvas, {
            timestamp: time(frame),
            duration: time(frame + 1) - time(frame),
            alpha: 'discard'
          })
          try {
            video.encode(image, { keyFrame: frame % (fps * 2) === 0 })
          } finally {
            image.close()
          }
          if (audio && mix) {
            const until = Math.round(Math.min(end, (frame + 1) / fps) * SAMPLE_RATE)
            while (sample < until) {
              const count = Math.min(1024, until - sample)
              const pcm = new codecs.api.Samples({
                format: 'f32-planar',
                numberOfChannels: 2,
                numberOfFrames: count,
                sampleRate: SAMPLE_RATE,
                timestamp: Math.round((sample * 1e6) / SAMPLE_RATE),
                data: pcmBlock(mix, sample, count)
              })
              try {
                audio.encode(pcm)
              } finally {
                pcm.close()
              }
              sample += count
            }
          }
          await codecs.drain(signal)
          if (performance.now() - lastYield > 70) {
            progress((frame + 1) / plan.frames)
            await new Promise<void>((resolve) => {
              setTimeout(resolve, 0)
            })
            lastYield = performance.now()
          }
        }
      } finally {
        media.dispose()
        renderer.invalidateAllPictures()
      }
    }
    signal.throwIfAborted()
    await codecs.flush(plan.frames)
  } finally {
    codecs.close()
    canvas.width = 0
    canvas.height = 0
  }
}

export async function encodeMovie(
  graph: SceneGraph,
  page: string,
  plan: MoviePlan,
  options: MovieOptions,
  write: WriteMovie,
  signal: AbortSignal,
  progress: (value: number) => void
) {
  signal.throwIfAborted()
  const renderer = await createOffscreenRenderer(await getCanvasKit())
  if (!renderer) throw new Error('Movie renderer unavailable')
  try {
    const writer = movieWriter(plan.format, write)
    await render({ renderer, graph, page, plan, options, signal, writer, progress })
  } finally {
    renderer.destroy()
  }
}
