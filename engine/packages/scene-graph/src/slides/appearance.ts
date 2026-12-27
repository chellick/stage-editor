import { readPluginData, withPluginData } from '../plugin-data/field'
import { OPEN_PENCIL_PLUGIN_DATA } from '../plugin-data/fields'
import type { Fill, SceneNode } from '../types'
import type { MediaAppearance } from './schema'

export type { MediaAppearance } from './schema'

type Layer = Pick<SceneNode,'pluginData'|'fills'>

/** A visible paint must own the source. A dormant effect never follows an unrelated replacement. */
export function readMediaAppearance(node: Layer, fill?: Fill): MediaAppearance | null {
  if (!node.pluginData.length) return null
  const effect = readPluginData(node.pluginData, OPEN_PENCIL_PLUGIN_DATA.mediaAppearance)
  if (!effect) return null
  const matches = (paint: Fill) =>
    paint.visible &&
    ((paint.type === 'IMAGE' && paint.imageHash === effect.hash) ||
      (paint.type === 'VIDEO' && paint.videoHash === effect.hash))
  return (fill ? matches(fill) : node.fills.some(matches)) ? effect : null
}

export function withMediaAppearance(
  node: Pick<Layer,'pluginData'>, appearance: MediaAppearance | null
): SceneNode['pluginData'] {
  return withPluginData(
    node.pluginData,
    OPEN_PENCIL_PLUGIN_DATA.mediaAppearance,
    appearance && (appearance.blur > 0 || appearance.overlay.a > 0) ? appearance : undefined
  )
}
