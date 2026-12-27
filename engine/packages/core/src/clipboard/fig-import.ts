import { materializeFigFragment } from '@open-pencil/fig'
import type { NodeChange } from '@open-pencil/kiwi/fig/codec'
import type { SceneGraph } from '@open-pencil/scene-graph'
import {
  captureTransferredState,
  removeGraphTransfer,
  applyGraphTransfer,
  prepareGraphTransfer
} from '@open-pencil/scene-graph/transfer'

import { readerSessionOptions, type FigReaderDiagnostic } from '#core/kiwi/fig/session/options'
import { heldShaderAssets, shaderAssetKey } from '#core/shaders/figma'

/** Interpret in isolation before any destination mutation. */
export function prepareClipboardImport(
  changes: NodeChange[],
  graph: SceneGraph,
  parentId: string,
  blobs: Uint8Array[] = [],
  offsetX = 0,
  offsetY = 0,
  preserveSlides = false,
  clips?: ReadonlyMap<string, Uint8Array>
) {
  const held = heldShaderAssets(graph)
  const diagnostics: FigReaderDiagnostic[] = []
  const fragment = materializeFigFragment(changes, blobs, {
    ...readerSessionOptions(diagnostics),
    preserveSlides,
    missingComponent: 'detach-empty',
    holdsShader: (asset) => held.has(shaderAssetKey(asset.key, asset.version))
  })
  if (clips) for (const [key, bytes] of clips) fragment.graph.images.set(key, bytes)
  const rootsToPaste: string[] = []
  function promote(id: string, depth: number) {
    const node = fragment.graph.getNode(id)
    if (
      preserveSlides &&
      node &&
      depth < 3 &&
      (node.type === 'SLIDE_ROW' || node.type === 'SLIDE_GRID')
    ) {
      for (const child of node.childIds) promote(child, depth + 1)
    } else rootsToPaste.push(id)
  }
  for (const id of fragment.rootIds) promote(id, 0)
  const plan = prepareGraphTransfer({
    source: fragment.graph,
    rootIds: rootsToPaste,
    dependencyPageIds: fragment.dependencyPageIds,
    target: graph,
    parentId
  })
  const roots = new Set(plan.rootIds)
  for (const node of plan.nodes) {
    if (roots.has(node.id)) {
      node.props.x = (node.props.x ?? 0) + offsetX
      node.props.y = (node.props.y ?? 0) + offsetY
    }
    // Figma's paste drops statuses: a pasted copy is a new design nobody has reviewed.
    if (node.props.status && node.props.source) {
      const { editedFields } = node.props.source
      node.props.status = null
      node.props.source = { ...node.props.source, editedFields: [...editedFields, 'status'] }
    }
  }
  // Keep top-level slides on the filmstrip even for a mixed transfer.
  const slideIds = preserveSlides
    ? plan.nodes.filter((n) => roots.has(n.id) && n.type === 'SLIDE').map((n) => n.id)
    : []
  const slides = new Set(slideIds)
  const looseIds = slides.size ? plan.rootIds.filter((id) => !slides.has(id)) : []
  let snapshot = plan
  const operation = {
    slideIds,
    looseIds,
    placeSlides: (rowId: string) => {
      for (const layer of plan.nodes)
        if (roots.has(layer.id) && layer.type === 'SLIDE') layer.parentId = rowId
    },
    sourceIds: fragment.sources,
    /** Records the paste skipped, as opening a file reports them. */
    diagnostics,
    plan,
    capture: () => {
      snapshot = captureTransferredState(graph, plan)
    },
    undo: () => removeGraphTransfer(graph, snapshot),
    redo: () => applyGraphTransfer(graph, snapshot),
    commit: () => applyGraphTransfer(graph, plan)
  }
  return operation
}
