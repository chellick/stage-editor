import { useEventListener } from '@vueuse/core'
import { computed, nextTick, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'

import type { EditorStore } from '@/app/editor/active-store'
import { rehearsalState } from '@/app/editor/slides/rehearsal'

import { createInk, newBoard, type InkCommand } from './ink'
import { ownsKey, shortcut } from './keys'
import type { PresenterCommand } from './schema'

export type Panel = 'overview' | 'shortcuts'
type Command = Exclude<PresenterCommand, { type: 'hello' | 'bye' | 'thumbnail' | 'moderate' }>
const CONTROLS_IDLE_MS = 2400
const controlSelector =
  '[data-slot=media-control],[data-slot=live-control],[data-slot=audience-control],[data-slot=show-control],[data-test-id=slide-islands]'

export function useShow(store: EditorStore, root: Readonly<Ref<HTMLElement | null>>) {
  const board = shallowRef(newBoard())
  const ink = createInk()
  const status = computed(() => store.state.presentation)
  const panel = ref<Panel | null>(null)
  const digits = ref('')
  const visible = ref(true)
  let idleTimer: ReturnType<typeof setTimeout> | undefined
  let jumpTimer: ReturnType<typeof setTimeout> | undefined
  let gesture: { id: number; x: number; y: number } | null = null
  const screen = computed(() => {
    const show = status.value
    return show?.slideIds[show.index]
  })
  watch(
    screen,
    (id) => {
      const slide = id ? store.graph.getNode(id) : null
      if (slide) board.value = ink.enter(board.value, slide)
    },
    { immediate: true, flush: 'sync' }
  )
  const hold = computed(() => board.value.paused || !!board.value.blank || !!panel.value)
  watch(hold, (value) => store.pausePresentation(value), { flush: 'sync' })

  function wake() {
    visible.value = true
    clearTimeout(idleTimer)
    idleTimer = setTimeout(() => {
      visible.value = false
    }, CONTROLS_IDLE_MS)
  }
  wake()
  function resumeFocus() {
    void nextTick(() => root.value?.focus({ preventScroll: true }))
  }
  function toggle(value: Panel | null) {
    panel.value = panel.value === value ? null : value
    if (!panel.value) resumeFocus()
    wake()
  }
  function draw(command: InkCommand) {
    board.value = ink.apply(board.value, command)
  }
  function command(action: Command) {
    const type = action.type
    if (type === 'stop') {
      store.stopPresenting()
      return
    }
    if (type === 'next' || type === 'previous' || type === 'slide') {
      if (board.value.blank) {
        draw({ type: 'blank', color: board.value.blank })
        if (type !== 'slide') return
      }
      if (panel.value) toggle(null)
      if (board.value.paused) draw({ type: 'pause' })
      digits.value = ''
      if (type === 'slide') store.presentSlide(action.index)
      else if (type === 'next') {
        if (!store.presentNext() && rehearsalState(store).value?.active) store.stopPresenting()
      } else store.presentPrevious()
      return
    }
    draw(action)
    if (type === 'blank') visible.value = false
  }

  function escape() {
    if (digits.value) digits.value = ''
    else if (panel.value) toggle(null)
    else if (board.value.blank) draw({ type: 'blank', color: board.value.blank })
    else if (board.value.tool !== 'pointer') draw({ type: 'tool', tool: 'pointer' })
    else store.stopPresenting()
  }
  function numberKey(key: string) {
    if (key === 'Backspace' && digits.value) digits.value = digits.value.slice(0, -1)
    else if (key === 'Enter' && digits.value) {
      const index = Number(digits.value) - 1
      digits.value = ''
      if (index >= 0 && index < (status.value?.slideIds.length ?? 0))
        command({ type: 'slide', index })
    } else if (/^\d$/.test(key)) {
      const max = String(status.value?.slideIds.length ?? 1).length
      digits.value = (digits.value + key).slice(-max)
    } else return false
    clearTimeout(jumpTimer)
    jumpTimer = setTimeout(() => {
      digits.value = ''
    }, CONTROLS_IDLE_MS)
    return true
  }
  function inControl(event: Event) {
    return event
      .composedPath()
      .some((el) => el instanceof HTMLElement && el.matches(controlSelector))
  }
  function editorKey(event: KeyboardEvent) {
    const target = event.target
    if (!(target instanceof HTMLElement) || !root.value?.contains(target)) return false
    if (target.closest('[data-test-id=slide-islands]')) return true
    return ownsKey(target, event)
  }
  function onKey(event: KeyboardEvent) {
    const plain = !event.ctrlKey && !event.metaKey && !event.altKey
    if (event.isComposing || !status.value) return
    if (event.key === 'Escape') escape()
    else if (panel.value) {
      if (event.key === '?' || event.key.toLowerCase() === 'g') toggle(null)
      else return
    } else if (editorKey(event)) return
    else if (plain && numberKey(event.key)) wake()
    else if (event.key === '?') toggle('shortcuts')
    else if (event.key.toLowerCase() === 'g' && plain) toggle('overview')
    else {
      const action = shortcut(event, status.value.slideIds.length, board.value.tool)
      if (!action) return
      if (!event.repeat || ['next', 'previous'].includes(action.type)) command(action)
    }
    event.preventDefault()
    event.stopPropagation()
  }
  function onPointerDown(event: PointerEvent) {
    if (inControl(event) || panel.value || !event.isPrimary) return
    if (event.pointerType === 'touch') {
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY }
      root.value?.setPointerCapture(event.pointerId)
      return
    }
    if (event.button === 0) command({ type: 'next' })
    if (event.button === 2) command({ type: 'previous' })
  }
  function onPointerUp(event: PointerEvent) {
    if (!gesture || gesture.id !== event.pointerId) return
    const x = event.clientX - gesture.x,
      y = event.clientY - gesture.y
    gesture = null
    if (Math.hypot(x, y) < 12) {
      if (!visible.value) wake()
      else command({ type: 'next' })
    } else if (Math.abs(x) > 42 && Math.abs(x) > Math.abs(y) * 1.25)
      command({ type: x < 0 ? 'next' : 'previous' })
  }
  useEventListener(window, 'keydown', onKey, { capture: true })
  useEventListener(root, 'pointermove', (event: PointerEvent) => {
    if (
      (!board.value.blank && board.value.tool === 'pointer') ||
      event.clientY > window.innerHeight - 118
    )
      wake()
  })
  useEventListener(root, 'pointercancel', () => {
    gesture = null
  })
  onScopeDispose(() => {
    clearTimeout(idleTimer)
    clearTimeout(jumpTimer)
  })
  return { board, panel, digits, visible, wake, command, toggle, onPointerDown, onPointerUp }
}
export type ShowControl = ReturnType<typeof useShow>
