import { readPluginData, withPluginData } from '../plugin-data/field'
import { OPEN_PENCIL_PLUGIN_DATA } from '../plugin-data/fields'
import type { HyperlinkTarget, SceneNode } from '../types'

type LinkedLayer = Pick<SceneNode, 'pluginData'>

/** Whole-layer links keep the same target representation as text ranges. */
export function readLayerLink(node: LinkedLayer): HyperlinkTarget | null {
  return readPluginData(node.pluginData, OPEN_PENCIL_PLUGIN_DATA.layerLink) ?? null
}

export function withLayerLink(
  node: LinkedLayer,
  link: HyperlinkTarget | null
): SceneNode['pluginData'] {
  return withPluginData(node.pluginData, OPEN_PENCIL_PLUGIN_DATA.layerLink, link ?? undefined)
}

/** A node target follows the same identity map as links inside text ranges. */
export function remapLayerLink(
  node: LinkedLayer,
  rename: (id: string) => string
): SceneNode['pluginData'] {
  if (!node.pluginData.length) return node.pluginData
  const target = readLayerLink(node)
  if (target?.type !== 'NODE') return node.pluginData
  const value = rename(target.value)
  return value === target.value ? node.pluginData : withLayerLink(node, { type: 'NODE', value })
}
