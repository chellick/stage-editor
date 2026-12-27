import { SceneGraph, type SceneNode } from '@open-pencil/scene-graph'
import { slideRows } from '@open-pencil/scene-graph/slides'

import { buildFigmaClipboardHTML } from '#core/clipboard'
import type { EditorContext } from '#core/editor/types'
import { exportBudget } from '#core/io/export-session'

import {
  captureClipboardSnapshot,
  type ClipboardNodeTree,
  type ClipboardSnapshot
} from './snapshot'

export type { ClipboardSnapshot } from './snapshot'

export interface CopyOptions {
  /** Copy properties: the same layers, marked so Paste skips them and Paste properties reads them. */
  properties?: boolean
}

export interface ClipboardPayload {
  snapshot?: ClipboardSnapshot
  html: string
  plainText: string
}

/**
 * The Figma payload is encoded from the snapshot alone, so everything the encoder resolves
 * by id — component dependencies, styles, variables — has to be indexed alongside the nodes.
 */
function graphForSnapshot(ctx: EditorContext, snapshot: ClipboardSnapshot): SceneGraph {
  const graph = new SceneGraph()
  graph.documentColorSpace = ctx.graph.documentColorSpace
  graph.images = snapshot.images
  function index(node: ClipboardNodeTree) {
    graph.nodes.set(node.id, node)
    for (const child of node.children ?? []) index(child)
  }
  for (const node of snapshot.nodes) index(node)
  for (const node of snapshot.componentDependencies) index(node)
  for (const node of snapshot.styleDefinitions) index(node)
  for (const collection of snapshot.variableDependencies.collections)
    graph.variableCollections.set(collection.id, collection)
  for (const variable of snapshot.variableDependencies.variables)
    graph.variables.set(variable.id, variable)
  return graph
}

export function createClipboardCopyActions(ctx: EditorContext) {
  async function prepareCopy(
    selectedNodes: SceneNode[],
    options: CopyOptions = {}
  ): Promise<ClipboardPayload> {
    if (selectedNodes.length === 0) return { html: '', plainText: '' }
    // Shift clicks and command clicks do not necessarily arrive in deck order.
    // A row selection means its slides, without a second copy of selected children.
    if (
      ctx.state.documentKind === 'slides' &&
      selectedNodes.some(
        (n) => n.type === 'SLIDE' || n.type === 'SLIDE_ROW' || n.type === 'SLIDE_GRID'
      )
    ) {
      const ids = new Set(selectedNodes.map((n) => n.id))
      const ordered = slideRows(ctx.graph, ctx.state.currentPageId)
        .flat()
        .filter(
          (n) =>
            ids.has(n.id) ||
            Boolean(n.parentId && ctx.graph.closest(n.parentId, (ancestor) => ids.has(ancestor.id)))
        )
      const layers = selectedNodes.filter(
        (n) => n.type !== 'SLIDE' && n.type !== 'SLIDE_ROW' && n.type !== 'SLIDE_GRID'
      )
      if (ordered.length) selectedNodes = [...ordered, ...layers]
    }
    const snapshot = captureClipboardSnapshot(ctx.graph, selectedNodes)
    if (options.properties) snapshot.properties = true
    const plainText = snapshot.nodes.map((node) => node.name).join('\n')
    const html = await buildFigmaClipboardHTML(
      snapshot.nodes,
      graphForSnapshot(ctx, snapshot),
      options.properties ? 'STYLE_PROPERTIES' : 'UNKNOWN',
      snapshot.nodes.length >= 8 ? exportBudget() : undefined
    )
    if (!html) throw new Error('Could not encode selection for the clipboard')
    return { html, plainText, snapshot }
  }
  return { prepareCopy }
}
