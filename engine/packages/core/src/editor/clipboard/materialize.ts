import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { remapInstanceOverrideState } from '@open-pencil/scene-graph/instances/overrides'
import { readLayerLink, withLayerLink, remapSlideReferences } from '@open-pencil/scene-graph/slides'
import { keepPastedBoundPaints, type AppliedBoundPaints } from '@open-pencil/scene-graph/variables'

import type { ClipboardNodeTree } from './snapshot'

/** Layers within a transfer have to share one ID map, including the main components. */
export function materializeTrees(graph: SceneGraph, applied: AppliedBoundPaints) {
  const copiedIds = new Map<string, string>()

  const createNodeTree = (source: ClipboardNodeTree, parentId: string) => {
    const { id: _id, childIds: _childIds, children = [], parentId: _parentId, ...rest } = source
    const node = graph.createNode(source.type, parentId, {
      ...structuredClone(rest),
      childIds: []
    })
    copiedIds.set(source.id, node.id)
    for (const child of children) createNodeTree(child, node.id)
    return node.id
  }

  function remapLinks(
    node: SceneNode,
    changes: Partial<ClipboardNodeTree>,
    detachExternal: boolean
  ) {
    const link = readLayerLink(node)
    const pluginData = remapSlideReferences(node, { layer: (key) => copiedIds.get(key) ?? key })
    if (pluginData !== node.pluginData) changes.pluginData = pluginData
    if (link?.type === 'NODE' && detachExternal && !copiedIds.has(link.value))
      changes.pluginData = withLayerLink({ pluginData }, null)
    if (node.styleRuns.some((run) => run.style.hyperlink?.type === 'NODE')) {
      changes.styleRuns = node.styleRuns.map((run) => {
        const link = run.style.hyperlink
        if (link?.type !== 'NODE') return run
        const local = copiedIds.get(link.value)
        if (!local && !detachExternal) return run
        return {
          ...run,
          style: { ...run.style, hyperlink: local ? { ...link, value: local } : null }
        }
      })
    }
  }

  function finish(detachExternal = false) {
    for (const id of copiedIds.values()) {
      const node = graph.getNode(id)
      if (!node) continue
      const changes: Partial<ClipboardNodeTree> = {}
      if (node.componentId && copiedIds.has(node.componentId))
        changes.componentId = copiedIds.get(node.componentId)
      if (node.instanceOverrides.descendants.size || node.instanceOverrides.self.size) {
        changes.instanceOverrides = remapInstanceOverrideState(node.instanceOverrides, {
          node: (key) => copiedIds.get(key) ?? key,
          variable: (key) => key,
          collection: (key) => key
        })
      }
      for (const field of ['connectorStart', 'connectorEnd'] as const) {
        const endpoint = node[field]
        if (!endpoint?.nodeId) continue
        const local = copiedIds.get(endpoint.nodeId)
        if (local || detachExternal) changes[field] = { ...endpoint, nodeId: local ?? null }
      }
      remapLinks(node, changes, detachExternal)
      if (Object.keys(changes).length) graph.updateNode(id, changes)
    }
    keepPastedBoundPaints(graph, copiedIds, applied)
  }
  return { createNodeTree, finish, copiedIds }
}
