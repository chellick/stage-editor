import { createSlidePlayer } from '@open-pencil/core/present'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { motionTimeline } from '@open-pencil/scene-graph/motion'
import {
  presentedSlides,
  resolveSlideTransition,
  timedBuild
} from '@open-pencil/scene-graph/slides'

import {
  mediaTracks,
  playbackRange,
  type ClipTrack,
  type GifTrack
} from '@/app/editor/slides/media/playback'
import { transitionSeconds } from '@/app/editor/slides/rehearsal/timing'

import type { MovieFormat } from './mp4'

export interface MovieOptions {
  /** Long edge. The first visible slide determines the aspect ratio. */
  resolution: 1280 | 1920 | 960
  fps: 24 | 30
  hold: number
  audio: boolean
  narration?: File
}
export interface ClipCue {
  track: ClipTrack
  start: number
  end: number
}
export interface MovieSlide {
  id: string
  next?: string
  start: number
  seconds: number
  transition: number
  clicks: number[]
  clips: ClipCue[]
  gifs: GifTrack[]
}
export interface MoviePlan {
  format: MovieFormat
  slides: MovieSlide[]
  frames: number
  seconds: number
}

function dimensions(first: SceneNode, { fps, resolution }: MovieOptions): MovieFormat {
  // AVC level 4.1 limits the frame to 8192 macroblocks, including portrait decks.
  const w = Math.max(1, first.width),
    h = Math.max(1, first.height)
  const scale = Math.min(resolution / Math.max(w, h), Math.sqrt((1920 * 1080) / (w * h)))
  const even = (value: number) => Math.max(16, 2 * Math.round((value * scale) / 2))
  let width = even(w),
    height = even(h)
  while (Math.ceil(width / 16) * Math.ceil(height / 16) > 8192) {
    if (width > height) width -= 2
    else height -= 2
  }
  return { width, height, fps }
}

function segment(
  graph: SceneGraph,
  node: SceneNode,
  next: string | undefined,
  start: number,
  hold: number
): MovieSlide {
  const steps = timedBuild(graph, node.id)
  const { clips, gifs } = mediaTracks(graph, node, null)
  const delay = resolveSlideTransition(graph, node)?.delay
  const transition = next ? transitionSeconds(graph, node.id) : 0
  const clicks: number[] = []
  const starts = new Map<string, number>(),
    ends = new Map<string, number>()
  const total = steps.reduce((seconds, step) => seconds + step.seconds, 0)
  const count = steps.filter((step) => step.onClick).length
  const gap = Math.min(0.65, Math.max(0, ((delay ?? hold) - total) / (count + 1)))
  let time = 0
  for (const step of steps) {
    if (step.onClick) {
      time += gap
      clicks.push(time)
    }
    for (const layer of step.layers) {
      const entering = layer.step.animation.phase === 'IN'
      if (entering) starts.set(layer.id, time + layer.start)
      else ends.set(layer.id, time + layer.start + layer.seconds)
    }
    time += step.seconds
  }
  const timeline = motionTimeline(node)
  let seconds = Math.max(
    hold,
    time + 0.35,
    timeline.autoplay && !timeline.loop ? timeline.duration : 0
  )
  const cues = clips.map((track) => {
    let show = 0,
      hide = Infinity
    let current = graph.getNode(track.id)
    const seen = new Set<string>()
    while (current && current.id !== node.id && !seen.has(current.id)) {
      seen.add(current.id)
      show = Math.max(show, starts.get(current.id) ?? 0)
      hide = Math.min(hide, ends.get(current.id) ?? Infinity)
      current = current.parentId ? graph.getNode(current.parentId) : undefined
    }
    const media = track.settings
    if (!media.loop && media.duration) {
      const range = playbackRange(media, media.duration)
      seconds = Math.max(seconds, Math.min(hide, show + (range.end - range.start) / media.rate))
    }
    return { track, start: show, end: hide }
  })
  seconds = Math.max(1 / 30, delay ?? seconds)
  for (const cue of cues) cue.end = Math.min(seconds, cue.end)
  return { id: node.id, next, start, seconds, transition, clicks, clips: cues, gifs }
}

export function moviePlan(graph: SceneGraph, page: string, options: MovieOptions): MoviePlan {
  const ids = presentedSlides(graph, page)
  const first = ids.length ? graph.getNode(ids[0]) : undefined
  if (!first) throw new Error('No visible slides')
  const format = dimensions(first, options)
  const slides: MovieSlide[] = []
  let duration = 0
  for (const [index, id] of ids.entries()) {
    const node = graph.getNode(id)
    if (!node) continue
    const slide = segment(graph, node, ids[index + 1], duration, options.hold)
    slides.push(slide)
    duration += slide.seconds + slide.transition
  }
  const frames = Math.max(1, Math.ceil(duration * format.fps - 1e-8))
  if (!Number.isFinite(frames) || duration > 24 * 3600) throw new Error('Invalid movie duration')
  return { slides, format, frames, seconds: frames / format.fps }
}

/** Forward-only export clock. Each click and transition starts at the exact
 * requested time, even when the frame grid falls just after it. */
export function moviePlayer(graph: SceneGraph, slide: MovieSlide) {
  const player = createSlidePlayer(graph, slide.next ? [slide.id, slide.next] : [slide.id])
  player.start(0)
  let cursor = 0
  let leaving = false
  return (time: number) => {
    while (cursor < slide.clicks.length && slide.clicks[cursor] <= Math.min(time, slide.seconds)) {
      player.next(slide.clicks[cursor++])
    }
    if (!leaving && slide.next && time >= slide.seconds) {
      leaving = true
      if (!player.tick(slide.seconds)) player.next(slide.seconds)
    }
    return player.sceneAt(time)
  }
}
