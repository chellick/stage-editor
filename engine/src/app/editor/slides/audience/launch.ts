import type { EditorStore } from '@/app/editor/active-store'

const requests = new WeakSet<object>()
export function showAudienceOptions(store: EditorStore) {
  const active =
    store.state.focusedSlideId ??
    Array.from(store.state.selectedIds).find((id) => store.graph.getNode(id)?.type === 'SLIDE')
  if (!store.present(active ?? null)) return false
  requests.add(store.graph)
  return true
}
export function requestedAudienceOptions(store: EditorStore) {
  return requests.delete(store.graph)
}
