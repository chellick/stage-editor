import { readPluginData, withPluginData } from '../plugin-data/field'
import { OPEN_PENCIL_PLUGIN_DATA } from '../plugin-data/fields'
import type { SceneNode } from '../types'
import type { SlidePrototype } from './prototype/schema'

export * from './prototype/schema'
export * from './prototype/flow'

type Carrier = Pick<SceneNode, 'pluginData' | 'fills'>

/** Check the image references too. A plugin value cannot reach into other
 * layers, including material on skipped slides, when exporting a snapshot. */
export function readPrototype(node: Carrier): SlidePrototype | null {
  const snapshot = readPluginData(node.pluginData, OPEN_PENCIL_PLUGIN_DATA.slidePrototype)
  if (!snapshot) return null
  const attached = new Set(
    node.fills.flatMap((f) => (f.type === 'IMAGE' && f.imageHash ? [f.imageHash] : []))
  )
  return snapshot.frames.every(
    (f) =>
      attached.has(f.poster) &&
      attached.has(f.image) &&
      f.layers?.every((layer) => !layer.image || attached.has(layer.image)) !== false
  )
    ? snapshot
    : null
}

export function withPrototype(node: Pick<Carrier, 'pluginData'>, data: SlidePrototype | null) {
  return withPluginData(node.pluginData, OPEN_PENCIL_PLUGIN_DATA.slidePrototype, data ?? undefined)
}
