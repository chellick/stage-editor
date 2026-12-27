import * as v from 'valibot'
import { onScopeDispose, watch } from 'vue'

import { slideSettings } from '@open-pencil/scene-graph/slides'

import type { EditorStore } from '@/app/editor/active-store'
import type { Engagement } from '@/app/editor/slides/audience/engagement'
import { makeSnapshotRenderer, snapshot } from '@/app/editor/slides/audience/snapshot'
import { useSlideThumbnails } from '@/app/editor/slides/thumbnails'

import { compressInk, type Board } from './ink'
import {
  presenterChannelName,
  presenterCommandSchema,
  type PresenterStatus,
  type PresenterUpdate
} from './schema'
import type { ShowControl } from './show'

/** Only a separate local notes window receives speaker data. A regular projection
 * never requests a deck of high resolution pictures in the background. */
export function usePresenterLink(store: EditorStore, show: ShowControl, engagement: Engagement) {
  let channel: BroadcastChannel | null = null
  let connected = false
  let current: string | null = null
  let renderer: Awaited<ReturnType<typeof makeSnapshotRenderer>> | undefined
  let version = 0
  let drawingFrame = 0
  let postedSlide = ''
  let pending = false
  let lastBoard: Board | null = null
  const visible = new Set<string>()
  const requested = new Set<string>()
  const thumbnails = useSlideThumbnails(store, { width: 440 })

  function status(): PresenterStatus | null {
    const presentation = store.state.presentation
    if (!presentation) return null
    return {
      type: 'status',
      title: store.state.documentName,
      slides: presentation.slideIds.map((id, index) => {
        const slide = store.graph.getNode(id)
        return {
          id,
          number: index + 1,
          thumbnail: thumbnails.urls.value.get(id) ?? null,
          notes: slide ? (slideSettings(slide)?.notes ?? '') : '',
          notesFormat: slide?.slide?.notesFormat
        }
      }),
      index: presentation.index,
      played: presentation.played,
      steps: presentation.steps,
      startedAt: presentation.startedAt
    }
  }

  function post(update: PresenterUpdate | null) {
    if (connected && update) channel?.postMessage(update)
  }
  function disconnect() {
    connected = false
    lastBoard = null
    visible.clear()
    version++
    postedSlide = ''
    if (current) URL.revokeObjectURL(current)
    current = null
    renderer?.destroy()
    renderer = undefined
    cancelAnimationFrame(drawingFrame)
    drawingFrame = 0
    for (const id of requested) thumbnails.want(id, false)
    requested.clear()
  }
  function request(id: string | undefined) {
    if (!id || requested.has(id)) return
    requested.add(id)
    thumbnails.want(id, true)
  }

  function release() {
    const view = store.state.presentation
    for (const id of requested) {
      if (
        visible.has(id) ||
        id === view?.slideIds[view.index] ||
        id === view?.slideIds[view.index + 1]
      )
        continue
      thumbnails.want(id, false)
      requested.delete(id)
    }
  }

  async function currentSlide() {
    const presentation = store.state.presentation
    if (!connected || !presentation || presentation.moving || pending) return
    const id = presentation.slideIds[presentation.index]
    const slide = store.graph.getNode(id)
    const key = id + '/' + presentation.played
    if (!slide || postedSlide === key) return
    const token = version
    if (!renderer) {
      pending = true
      try {
        const prepared = await makeSnapshotRenderer()
        if (token !== version) {
          prepared.destroy()
          return
        }
        renderer = prepared
      } finally {
        pending = false
      }
      return currentSlide()
    }
    const bytes = snapshot(renderer, store, slide)
    const previous = current
    current = URL.createObjectURL(new Blob([bytes.slice()], { type: 'image/jpeg' }))
    postedSlide = key
    post({ type: 'current', id, thumbnail: current })
    if (previous) URL.revokeObjectURL(previous)
  }
  function refresh() {
    const view = store.state.presentation
    if (!connected || !view) return
    release()
    request(view.slideIds[view.index])
    request(view.slideIds[view.index + 1])
    post(status())
    void currentSlide().catch(() => {
      // The filmstrip picture is the fallback on a device with no extra surface.
      postedSlide = ''
    })
  }
  function onCommand(event: MessageEvent<unknown>) {
    const checked = v.safeParse(presenterCommandSchema, event.data)
    if (!checked.success) return
    const action = checked.output
    if (action.type === 'hello') {
      connected = true
      postedSlide = ''
      refresh()
      lastBoard = show.board.value
      post(lastBoard)
      post(engagement.snapshot.value)
    } else if (action.type === 'bye') disconnect()
    else if (action.type === 'thumbnail') {
      const id = store.state.presentation?.slideIds[action.index]
      if (!id || !connected) return
      if (action.visible) {
        visible.add(id)
        request(id)
      } else {
        visible.delete(id)
        release()
      }
    } else if (action.type === 'moderate') {
      if (connected) engagement.moderate(action)
    } else if (connected) show.command(action)
  }

  watch(
    () => store.state.presentation?.id,
    (id) => {
      post({ type: 'ended' })
      disconnect()
      channel?.close()
      channel = id ? new BroadcastChannel(presenterChannelName(id)) : null
      channel?.addEventListener('message', onCommand)
    },
    { immediate: true }
  )
  watch(() => store.state.presentation, refresh)
  watch(thumbnails.urls, (now, before) => {
    if (!connected) return
    for (const id of before.keys())
      if (!now.has(id)) post({ type: 'thumbnail', id, thumbnail: null })
    for (const [id, thumbnail] of now)
      if (before.get(id) !== thumbnail) post({ type: 'thumbnail', id, thumbnail })
  })
  watch(engagement.snapshot, post)
  watch(show.board, () => {
    if (!connected || drawingFrame) return
    drawingFrame = requestAnimationFrame(() => {
      drawingFrame = 0
      post(compressInk(show.board.value, lastBoard))
      lastBoard = show.board.value
    })
  })
  onScopeDispose(() => {
    post({ type: 'ended' })
    disconnect()
    channel?.close()
  })
}
