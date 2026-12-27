import { clamp } from 'es-toolkit/math'
import * as v from 'valibot'

import type { NodeChange } from '@open-pencil/kiwi/fig/codec'
import type { Fill, PluginDataEntry, SceneNode } from '@open-pencil/scene-graph'
import { OPEN_PENCIL_PLUGIN_DATA, readPluginData } from '@open-pencil/scene-graph/plugin-data'
import { defaultSlideMedia, withSlideMedia, type SlideMedia } from '@open-pencil/scene-graph/slides'

import type { KiwiNodeChange } from '../export/context'
import { motionTimelineOf } from '../motion'
import { mediaHash } from '../paint'
import { extractPluginData } from '../plugin-data'
import { linkMetadata } from './links'

const numericSchema = v.optional(v.pipe(v.number(), v.finite()))
const flagSchema = v.optional(v.boolean())
const trim = { startTimeMs: numericSchema, endTimeMs: numericSchema }
const playbackSchema = v.looseObject({
  ...trim,
  autoplay: flagSchema,
  mediaLoop: flagSchema,
  muted: flagSchema,
  showControls: flagSchema,
  playbackRate: numericSchema
})
const fillSchema = v.looseObject({
  videoFillPlayback: v.looseObject({
    ...trim,
    volume: numericSchema,
    mute: flagSchema,
    sourceVideoDurationMs: numericSchema
  })
})

const milliseconds = (time: number) => Math.min(4294967295, Math.round(time * 1000))

// Retain the editor's sub-millisecond precision unless another app changed the clip.
function seconds(ms: number | undefined, fallback: number) {
  return ms === undefined || milliseconds(fallback) === ms ? fallback : Math.max(0, ms / 1000)
}
function float(value: number | undefined, fallback: number) {
  return value === undefined || Math.fround(fallback) === value ? fallback : value
}

function importRange(
  clip: SlideMedia,
  playback: v.InferOutput<typeof playbackSchema> | undefined,
  fill: v.InferOutput<typeof fillSchema>['videoFillPlayback'] | undefined
) {
  const duration = seconds(fill?.sourceVideoDurationMs, clip.duration)
  const begin = seconds(playback?.startTimeMs ?? fill?.startTimeMs, clip.start)
  const start = duration && begin >= duration ? 0 : begin
  const end = seconds(playback?.endTimeMs ?? fill?.endTimeMs, clip.end)

  return {
    duration,
    start,
    end: end <= start ? 0 : Math.min(end, duration || end),
    rate: clamp(float(playback?.playbackRate, clip.rate), 0.25, 4),
    volume: clamp(float(fill?.volume, clip.volume), 0, 1)
  }
}

function importFlags(
  clip: SlideMedia,
  playback: v.InferOutput<typeof playbackSchema> | undefined,
  fill: v.InferOutput<typeof fillSchema>['videoFillPlayback'] | undefined,
  shared: boolean
) {
  return {
    autoplay: shared ? clip.autoplay : (playback?.autoplay ?? clip.autoplay),
    controls: playback?.showControls ?? clip.controls,
    loop: shared ? clip.loop : (playback?.mediaLoop ?? clip.loop),
    muted: shared ? clip.muted : (playback?.muted ?? fill?.mute ?? clip.muted)
  }
}

function importMedia(nc: NodeChange, hash: string, pluginData: PluginDataEntry[]) {
  const p = v.safeParse(playbackSchema, nc.videoPlayback)
  const f = v.safeParse(
    fillSchema,
    nc.fillPaints?.find((paint) => mediaHash(paint.video) === hash)
  )
  if (!p.success && !f.success) return pluginData
  const playback = p.success ? p.output : undefined
  const fill = f.success ? f.output.videoFillPlayback : undefined
  const saved = readPluginData(pluginData, OPEN_PENCIL_PLUGIN_DATA.slideMedia)
  const clip = saved?.hash === hash ? saved : defaultSlideMedia(hash)
  const shared = nc.timelineDuration !== undefined && saved?.hash === hash
  return withSlideMedia(
    { pluginData },
    {
      ...clip,
      ...importRange(clip, playback, fill),
      ...importFlags(clip, playback, fill, shared)
    }
  )
}

/** Kiwi shares videoPlayback between video and animation timelines. A video
 * by itself must not create an unrelated two-second frame animation. */
export function playbackProperties(nc: NodeChange, fills: Fill[]) {
  const pluginData = linkMetadata(nc, extractPluginData(nc))
  const hash = fills.find((fill) => fill.type === 'VIDEO' && fill.videoHash)?.videoHash
  if (!hash || !/^[a-f0-9]{40}$/.test(hash)) return { pluginData, timeline: motionTimelineOf(nc) }
  const timeline =
    nc.timelineDuration !== undefined ||
    nc.keyframeTracks !== undefined ||
    nc.animationPresets !== undefined
  return {
    pluginData: importMedia(nc, hash, pluginData),
    timeline: timeline ? motionTimelineOf(nc) : null
  }
}

/** Playback controls live on the owning node. Newer fills also keep source
 * duration, volume and the trim. Keep existing timeline offsets and bindings. */
export function serializePlayback(node: SceneNode, nc: KiwiNodeChange) {
  if (!nc.fillPaints?.some((paint) => paint.type === 'VIDEO')) return
  const media = readPluginData(node.pluginData, OPEN_PENCIL_PLUGIN_DATA.slideMedia)
  if (!media) return
  const index = nc.fillPaints.findIndex(
    (paint) => paint.type === 'VIDEO' && mediaHash(paint.video) === media.hash
  )
  if (index === -1) return
  const paint = nc.fillPaints[index]
  const existing = v.safeParse(fillSchema, paint)
  const frame = { startTimeMs: milliseconds(media.start), endTimeMs: milliseconds(media.end) }
  const videoFillPlayback = {
    ...(existing.success ? existing.output.videoFillPlayback : {}),
    ...frame,
    sourceVideoDurationMs: milliseconds(media.duration),
    volume: media.volume,
    mute: media.muted
  }
  nc.fillPaints = nc.fillPaints.map((item, i) =>
    index === i ? { ...item, videoFillPlayback } : item
  )
  const playback = v.safeParse(playbackSchema, nc.videoPlayback)
  nc.videoPlayback = {
    ...(playback.success ? playback.output : {}),
    ...frame,
    autoplay: node.timeline?.autoplay ?? media.autoplay,
    mediaLoop: node.timeline?.loop ?? media.loop,
    muted: node.timeline?.muted ?? media.muted,
    showControls: media.controls,
    playbackRate: media.rate
  }
}
