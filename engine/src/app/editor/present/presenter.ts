import { useEventListener } from '@vueuse/core'
import * as v from 'valibot'
import { onScopeDispose, shallowRef } from 'vue'

import type { EngagementStatus } from '@/app/editor/slides/audience/engagement/schema'

import { newBoard, expandInk } from './ink'
import {
  presenterChannelName,
  presenterUpdateSchema,
  type PresenterCommand,
  type PresenterStatus
} from './schema'

/**
 * The presenter's side of a presentation: where it is, as the window presenting it says, and the
 * commands to send it. `ended` is true once that window says so or closes the presentation.
 */
export function usePresenter(presentationId: string) {
  const status = shallowRef<PresenterStatus | null>(null)
  const board = shallowRef(newBoard())
  const picture = shallowRef<{ id: string; thumbnail: string } | null>(null)
  const audience = shallowRef<EngagementStatus | null>(null)
  const ended = shallowRef(false)
  let disposed = false
  const channel = new BroadcastChannel(presenterChannelName(presentationId))

  channel.addEventListener('message', (event: MessageEvent<unknown>) => {
    const parsed = v.safeParse(presenterUpdateSchema, event.data)
    if (!parsed.success) return
    const value = parsed.output
    if (value.type === 'ended') ended.value = true
    else if (value.type === 'engagement') audience.value = value
    else if (value.type === 'board') board.value = value
    else if (value.type === 'delta') board.value = expandInk(board.value, value)
    else if (value.type === 'current') picture.value = value
    else if (value.type === 'thumbnail') {
      if (!status.value) return
      const slides = status.value.slides.map((slide) =>
        slide.id === value.id ? { ...slide, thumbnail: value.thumbnail } : slide
      )
      status.value = { ...status.value, slides }
    } else {
      if (status.value?.index !== value.index || status.value?.played !== value.played)
        picture.value = null
      status.value = value
      ended.value = false
    }
  })

  function send(command: PresenterCommand): void {
    if (!disposed) channel.postMessage(command)
  }

  // The presenting window answers with where it is.
  send({ type: 'hello' })
  useEventListener(window, 'pagehide', () => send({ type: 'bye' }))
  useEventListener(window, 'pageshow', (event) => {
    if (event.persisted) send({ type: 'hello' })
  })
  onScopeDispose(() => {
    send({ type: 'bye' })
    disposed = true
    channel.close()
  })

  return { status, ended, send, board, picture, audience }
}
