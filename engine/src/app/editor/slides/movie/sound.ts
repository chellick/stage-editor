import { playbackRange } from '@/app/editor/slides/media/playback'

import { SAMPLE_RATE } from './mp4'
import type { MovieOptions, MoviePlan, MovieSlide } from './schedule'

export interface Sound {
  left: Float32Array
  right: Float32Array
  begin: number
  end: number
  offset: number
  length: number
  loop: boolean
  rate: number
  volume: number
}

function channels(buffer: AudioBuffer) {
  const left = buffer.getChannelData(0)
  return { left, right: buffer.numberOfChannels >= 2 ? buffer.getChannelData(1) : left }
}

/** PCM blocks aligned to the global 48kHz clock, across video frame boundaries. */
export function pcmBlock(sources: readonly Sound[], start: number, size: number) {
  const stereo = new Float32Array(size * 2)
  for (const source of sources) {
    const from = Math.max(0, source.begin - start)
    const to = Math.min(size, source.end - start)
    for (let i = from; i < to; i++) {
      let elapsed = (i + start - source.begin) * source.rate
      if (elapsed >= source.length && !source.loop) break
      if (source.loop) elapsed %= source.length
      const position = source.offset + elapsed
      const p = Math.floor(position)
      const q = Math.min(p + 1, source.left.length - 1)
      const f = position - p
      stereo[i] += ((1 - f) * source.left[p] + f * source.left[q]) * source.volume
      stereo[i + size] += ((1 - f) * source.right[p] + f * source.right[q]) * source.volume
    }
  }
  for (let i = 0; i < stereo.length; i++) stereo[i] = Math.max(-1, Math.min(1, stereo[i]))
  return stereo
}

const sample = (seconds: number) => Math.round(seconds * SAMPLE_RATE)

/** Segment-at-a-time audio decoding bounds the number of uncompressed clips in memory.
 * A voiceover is never inferred from notes or a recording device. */
export async function soundtrack(plan: MoviePlan, options: MovieOptions, signal: AbortSignal) {
  const context = new OfflineAudioContext(2, 1, SAMPLE_RATE)
  const voice: Sound[] = []
  if (options.narration) {
    const buffer = await context.decodeAudioData(await options.narration.arrayBuffer())
    signal.throwIfAborted()
    voice.push({
      ...channels(buffer),
      begin: 0,
      end: sample(plan.seconds),
      offset: 0,
      length: buffer.length,
      loop: false,
      rate: 1,
      volume: 1
    })
  }
  async function sounds(slide: MovieSlide) {
    const result = [...voice]
    const loaded = new Map<string, AudioBuffer | null>()
    if (!options.audio) return result
    for (const cue of slide.clips) {
      signal.throwIfAborted()
      const { settings, bytes } = cue.track
      if (!bytes || settings.muted || !settings.volume || cue.end <= cue.start) continue
      let buffer = loaded.get(settings.hash)
      if (buffer === undefined) {
        buffer = await context.decodeAudioData(bytes.slice().buffer).catch((error) => {
          // Video-only files legitimately carry no soundtrack.
          if (
            settings.kind === 'video' &&
            error instanceof DOMException &&
            error.name === 'EncodingError'
          )
            return null
          throw error
        })
        loaded.set(settings.hash, buffer)
      }
      if (!buffer) continue
      const range = playbackRange(settings, buffer.duration)
      const offset = sample(range.start)
      const length = Math.min(buffer.length, sample(range.end)) - offset
      if (length < 1) continue
      result.push({
        ...channels(buffer),
        begin: sample(slide.start + cue.start),
        end: sample(slide.start + cue.end),
        offset,
        length,
        loop: settings.loop,
        rate: settings.rate,
        volume: settings.volume
      })
    }
    return result
  }
  return sounds
}
