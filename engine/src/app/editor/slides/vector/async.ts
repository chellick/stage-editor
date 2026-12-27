import { watchDebounced } from '@vueuse/core'
import { computed, onScopeDispose, shallowRef, watch, type ComputedRef } from 'vue'

import type { Editor } from '@open-pencil/core'
import type { OffsetResult } from '@open-pencil/core/canvas'

import {
  current,
  previewVector,
  type VectorSession,
  type VectorPreview,
  type VectorOptions,
  type VectorPlan
} from './actions'

function collect(session: VectorSession, results: OffsetResult[] | null): VectorPreview {
  if (results?.length !== session.targets.length) return { status: 'failed' }
  const plans: VectorPlan[] = []
  for (const [index, result] of results.entries()) {
    if (result.status !== 'ok') return result
    plans.push({ target: session.targets[index].node, parts: [result.network] })
  }
  return { status: 'ok', plans }
}

export function useVectorPreview(
  editor: Editor,
  session: VectorSession | null,
  options: ComputedRef<VectorOptions>
) {
  const heavy =
    session?.mode === 'offset' &&
    session.targets.reduce((n, t) => n + (t.node.vectorNetwork?.segments.length ?? 4), 0) >= 640
  const processed = shallowRef<VectorPreview>({ status: 'pending' })
  if (heavy && session) {
    const target = session
    let worker: Worker | undefined
    let closed = false
    function clear() {
      worker?.terminate()
      worker = undefined
      processed.value = { status: 'pending' }
    }
    watch(options, clear, { flush: 'sync' })
    onScopeDispose(() => {
      closed = true
      clear()
    })
    watchDebounced(
      options,
      (value) => {
        if (closed) return
        try {
          const active = new Worker(new URL('./offset-worker.js', import.meta.url), {
            type: 'module'
          })
          worker = active
          function complete(results: OffsetResult[] | null) {
            if (active !== worker) return
            clear()
            processed.value = collect(target, results)
          }
          active.onmessage = (event: MessageEvent<OffsetResult[] | null>) => complete(event.data)
          active.onerror = (error) => {
            error.preventDefault()
            complete(null)
          }
          active.onmessageerror = () => complete(null)
          active.postMessage(
            { contours: session.targets.map(({ contours }) => contours), options: value },
            []
          )
        } catch {
          clear()
          processed.value = { status: 'failed' }
        }
      },
      { immediate: true, debounce: 110 }
    )
  }
  const preview = computed<VectorPreview>(() => {
    void editor.state.sceneVersion
    if (!session) return { status: 'stale' }
    try {
      if (heavy) return current(editor, session) ? processed.value : { status: 'stale' }
      return previewVector(editor, session, options.value)
    } catch {
      return { status: 'failed' }
    }
  })
  return { preview, heavy }
}
