import { SceneGraph } from '@open-pencil/scene-graph'

// An async export can process hundreds of slides in a single microtask chain.
// Leave time to paint, navigate and edit between batches of pages.
export function exportBudget() {
  let started = performance.now()
  return async () => {
    if (performance.now() - started < 10) return
    const host: typeof globalThis & { scheduler?: { yield?: () => Promise<void> } } = globalThis
    await (host.scheduler?.yield?.() ??
      new Promise<void>((resolve) => {
        setTimeout(resolve, 0)
      }))
    started = performance.now()
  }
}

/**
 * Keep one view of the document while a large export yields to the editor.
 * Images are content addressed. A layer stays shared and read-only until the
 * first edit to it or one of its descendants, including instance overrides.
 */
export async function exportView<T>(
  source: SceneGraph,
  run: (view: SceneGraph) => Promise<T>
): Promise<T> {
  const view = new SceneGraph()
  view.rootId = source.rootId
  view.nodes = new Map(source.nodes)
  view.images = new Map(source.images)
  view.documentKind = source.documentKind
  view.documentColorSpace = source.documentColorSpace
  view.variables = structuredClone(source.variables)
  view.variableCollections = structuredClone(source.variableCollections)
  view.instanceIndex = structuredClone(source.instanceIndex)
  view.connectorIds = new Set(source.connectorIds)
  function preserve(id: string) {
    let current = view.getNode(id)
    while (current && current === source.getNode(current.id)) {
      view.nodes.set(current.id, structuredClone(current))
      current = current.parentId ? view.getNode(current.parentId) : undefined
    }
  }
  const stop = source.observeNodeChanges({
    created: () => {
      // The export's node map already excludes additions.
    },
    before: (node) => preserve(node.id),
    previewed: (node) => preserve(node.id)
  })
  try {
    return await run(view)
  } finally {
    stop()
  }
}
