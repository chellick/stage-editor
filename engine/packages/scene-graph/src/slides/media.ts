import { readPluginData, withPluginData } from '../plugin-data/field'
import { OPEN_PENCIL_PLUGIN_DATA } from '../plugin-data/fields'
import type { SceneNode } from '../types'
import type { SlideMedia } from './schema'

export type { SlideMedia } from './schema'

/** Clips from other editors can have a VIDEO fill without our playback preferences. */
export function defaultSlideMedia(hash: string): SlideMedia {
  return {
    hash,
    kind: 'video',
    mime: '',
    duration: 0,
    start: 0,
    end: 0,
    autoplay: false,
    controls: true,
    loop: false,
    muted: false,
    volume: 1,
    rate: 1
  }
}

/** A playback setting belongs to its fill. Replacing the fill must not play the old file. */
export function readSlideMedia(node: Pick<SceneNode, 'fills' | 'pluginData'>): SlideMedia | null {
  const hash = node.fills.find((fill) => fill.type === 'VIDEO' && fill.videoHash)?.videoHash
  if (!hash) return null
  const saved = readPluginData(node.pluginData, OPEN_PENCIL_PLUGIN_DATA.slideMedia)
  return saved?.hash === hash ? saved : defaultSlideMedia(hash)
}

export function withSlideMedia(
  node: Pick<SceneNode, 'pluginData'>,
  media: SlideMedia | null
): SceneNode['pluginData'] {
  return withPluginData(node.pluginData, OPEN_PENCIL_PLUGIN_DATA.slideMedia, media ?? undefined)
}
