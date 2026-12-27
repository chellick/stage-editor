import { tryOnScopeDispose } from '@vueuse/core'

import type { Editor, NodePreview } from '@open-pencil/core'
import type { SceneNode } from '@open-pencil/scene-graph'

/** Preview text attributes without writing history or ending an active typing step. */
export function createTypographyPreview(editor: Editor) {
  let current: NodePreview | undefined

  function cancel() {
    current?.cancel()
    current = undefined
  }
  tryOnScopeDispose(cancel)

  async function show(
    targets: readonly SceneNode[],
    prepare: (target: SceneNode) => Promise<Partial<SceneNode>>
  ) {
    cancel()
    if (targets.length === 0) return
    const preview = editor.beginNodePreview()
    current = preview
    const editing = editor.state.editingTextId
    const selection = editor.state.textSelectionVersion
    const changes = await Promise.all(targets.map(prepare)).catch(() => null)
    // A newer hover, a closed menu or a changed selection retires even an in-flight font.
    if (preview.closed) return
    if (
      !changes ||
      editing !== editor.state.editingTextId ||
      selection !== editor.state.textSelectionVersion
    ) {
      cancel()
      return
    }
    for (const [index, target] of targets.entries()) {
      preview.update(target.id, editor.layerChanges(target.id, changes[index], 'preview'))
    }
  }

  return { show, cancel }
}
