import { shallowRef, watch, type ShallowRef } from 'vue'

import type { SceneGraph } from '@open-pencil/scene-graph'

import { ownEditorStore, type EditorStore } from '@/app/editor/active-store'

import { createRecorder } from './recorder'
import { manualPlayback, type Take } from './timing'

interface Session {
  active: boolean
  saved: boolean
  takes: Take[]
  elapsed: (now: number) => number
  total: (now: number) => number
  retry: () => void
}
const sessions = new WeakMap<SceneGraph, ShallowRef<Session | null>>()
export function rehearsalState(store: EditorStore) {
  const existing = sessions.get(store.graph)
  if (existing) return existing
  const state = shallowRef<Session | null>(null)
  sessions.set(store.graph, state)
  return state
}
export function startRehearsal(editor: EditorStore) {
  const store = ownEditorStore(editor)
  if (store.state.presentation) return false
  const state = rehearsalState(store)
  const { graph, ids, saved } = manualPlayback(store.graph, store.state.currentPageId)
  if (!ids.length || !store.present(null, graph)) return false
  const first = currentStatus(store)
  if (!first) return false
  const now = () => performance.now() / 1000
  const record = createRecorder(graph, ids, first, now())
  const session: Session = {
    active: true,
    saved,
    takes: [],
    elapsed: record.elapsed,
    total: record.total,
    retry() {
      const status = store.state.presentation
      if (!status) return
      store.presentSlide(status.index)
      record.restart(now())
    }
  }
  state.value = session
  const stop = watch(
    () => store.state.presentation,
    (status) => {
      if (status?.id === first.id) {
        record.update(status, now())
        return
      }
      stop()
      state.value = { ...session, active: false, takes: record.finish(now()) }
    },
    { flush: 'sync' }
  )
  return true
}
function currentStatus(store: EditorStore) {
  return store.state.presentation
}
export function rehearsalTime(seconds: number) {
  const tenths = Math.floor(seconds * 10)
  const minutes = String(Math.floor(tenths / 600)).padStart(2, '0')
  const rest = String(Math.floor(tenths / 10) % 60).padStart(2, '0')
  return minutes + ':' + rest + '.' + String(tenths % 10)
}
