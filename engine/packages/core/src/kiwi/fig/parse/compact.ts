import type { SceneNode } from '@open-pencil/scene-graph'
import { createDefaultNode } from '@open-pencil/scene-graph/node-defaults'

/** In-process transport between the two halves of one build only. A scene
 * node has hundreds of fields, most unchanged from its type's defaults. */
export type CompactLayer = [string, SceneNode['type'], Partial<SceneNode>]

const baselines = new Map<SceneNode['type'], SceneNode>()

export function compactLayer(node: SceneNode): CompactLayer {
  let baseline = baselines.get(node.type)
  if (!baseline) {
    baseline = createDefaultNode(() => '', node.type)
    baselines.set(node.type, baseline)
  }
  const fields: Partial<SceneNode> = {}
  for (const key in node) {
    if (key === 'id' || key === 'type') continue
    const name = key as keyof SceneNode
    const value = node[name]
    const normal = baseline[name]
    if (Object.is(value, normal)) continue
    if (Array.isArray(value) && value.length === 0 && Array.isArray(normal) && normal.length === 0)
      continue
    Reflect.set(fields, name, value)
  }
  return [node.id, node.type, fields]
}

export function unpackLayer([id, type, fields]: CompactLayer): SceneNode {
  const node = createDefaultNode(() => id, type, fields)
  // Match normalizeImportedNode in the regular, small-document reader.
  node.variableBindingScales = { ...node.variableBindingScales }
  node.variableAssignmentScales = { ...node.variableAssignmentScales }
  return node
}

export function receiveDeckLayers() {
  const nodes = new Map<string, SceneNode>()
  return {
    add(chunk: CompactLayer[]) {
      for (const record of chunk) {
        const node = unpackLayer(record)
        nodes.set(node.id, node)
      }
    },
    complete(expected = 0) {
      if (nodes.size !== expected) throw new Error('Incomplete deck from reader')
      return expected ? nodes : undefined
    }
  }
}
