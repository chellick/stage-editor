import { getNodeEditCapability, resolveEditorProfile, type Editor } from '@open-pencil/core'
import type { SceneNode } from '@open-pencil/scene-graph'
import { slotScope } from '@open-pencil/scene-graph/slots'

export const slideLayoutContainers = new Set(['FRAME', 'COMPONENT', 'COMPONENT_SET'])

/** A single level only. Never climb through an unrelated frame to reach a distant layout. */
export function removalTargets(editor: Editor) {
  const { graph, state } = editor
  const profile = resolveEditorProfile(state)
  if (!profile.edits || profile.layerEdits !== 'all' || state.presentation || state.nodeEditState)
    return
  const selected = editor.getSelectedNodes()
  const first = selected.at(0)
  if (!first) return
  const eligible = (node: SceneNode) =>
    !graph.closest(
      node.id,
      (parent) => parent.locked || parent.internalOnly || parent.type === 'INSTANCE'
    ) &&
    slotScope(graph, node.id).kind !== 'locked' &&
    getNodeEditCapability(graph, node.id).editable
  const automatic = (node: SceneNode) =>
    slideLayoutContainers.has(node.type) && node.layoutMode !== 'NONE'
  if (!selected.every(eligible)) return
  if (selected.every(automatic)) return { parent: false, ids: selected.map((node) => node.id) }
  if (
    !first.parentId ||
    selected.some((node) => node.parentId !== first.parentId || automatic(node))
  )
    return
  const parent = graph.getNode(first.parentId)
  if (!parent || !automatic(parent) || !eligible(parent)) return
  return { parent: true, ids: [parent.id] }
}

export function removeAutoLayout(editor: Editor, label: string) {
  const targets = removalTargets(editor)
  if (!targets) return
  editor.undo.runBatch(label, () => {
    for (const id of targets.ids) editor.setLayoutMode(id, 'NONE')
  })
  editor.requestRender()
}
