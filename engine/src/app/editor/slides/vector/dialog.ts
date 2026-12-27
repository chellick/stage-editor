import { shallowRef } from 'vue'

import type { SceneGraph } from '@open-pencil/scene-graph'

export type VectorDialogMode = 'split' | 'offset' | 'simplify'

interface Request {
  tabId: string
  graph: SceneGraph
  mode: VectorDialogMode
}

export const vectorRequest = shallowRef<Request>()
export function showVectorDialog(tabId: string, graph: SceneGraph, mode: VectorDialogMode) {
  vectorRequest.value = { tabId, graph, mode }
}
