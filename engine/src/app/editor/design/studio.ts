import { computed, onDeactivated, ref, watch } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'
import type { SceneNode } from '@open-pencil/scene-graph'
import { triggerOf, type Flow } from '@open-pencil/scene-graph/slides'

import type { EditorStore } from '@/app/editor/active-store'
import { whenDocumentOpened } from '@/app/editor/preparation/opened'
import { startingFlow, startingFrame, reactions } from '@/app/editor/slides/prototype/reactions'
import { stageHost } from '@/app/stage/host'
import { onStageCommand } from '@/app/stage/session'
import { getActiveTabId, type Tab } from '@/app/tabs'

import { screens, screenOptions, connect, connection, linkedActions } from './flow'

const active = new WeakMap<EditorStore, ReturnType<typeof selectionState>>()
function selectionState() {
  return ref({ node: '', index: 0 })
}
export function selectedFlow(store: EditorStore) {
  let selection = active.get(store)
  if (!selection) {
    selection = selectionState()
    active.set(store, selection)
  }
  return selection
}
export function appendFlow(
  store: EditorStore,
  node: SceneNode,
  actions: Flow[],
  target?: string,
  copy?: Flow
) {
  const trigger = actions.some((a) => triggerOf(a) === 'click') ? 'hover' : 'click'
  const next = copy ?? { ...connection(target), trigger, kind: target ? 'go' : 'back' }
  connect(store, node, [...actions, next])
  selectedFlow(store).value = { node: node.id, index: actions.length }
}

export function flowContext(store: EditorStore) {
  const frames = screens(store)
  const { graph, state } = store
  const page = graph.getNode(state.currentPageId)
  const first = page && startingFrame(page)
  const start =
    frames.find((n) => screenOptions(n)?.start) ??
    frames.find((n) => startingFlow(n) !== undefined || Boolean(first && n.source.id === first)) ??
    frames[0]
  const ids = new Set(frames.map((n) => n.id))
  const picked = state.selectedIds.size === 1 ? graph.getNode([...state.selectedIds][0]) : undefined
  const screen = picked && graph.closest(picked.id, (n) => ids.has(n.id))
  const node = screen ? picked : undefined
  function flows(n: SceneNode): Flow[] {
    const own = linkedActions(n)
    if (own) return own
    return reactions(n).flatMap(({ motion, target }) => {
      if (motion.kind === 'scroll') return []
      const dest = target && frames.find((f) => f.id === target || f.source.id === target)
      return [
        {
          ...connection(dest ? dest.id : undefined),
          kind: motion.kind,
          effect: motion.effect === 'out' ? 'slide' : motion.effect,
          trigger: motion.trigger,
          key: motion.key,
          easing: motion.easing,
          seconds: motion.seconds,
          delay: motion.delay,
          direction: motion.direction
        }
      ]
    })
  }
  const actions = node ? flows(node) : []
  const stateIndex = selectedFlow(store).value
  const index =
    node && node.id === stateIndex.node
      ? Math.min(stateIndex.index, Math.max(0, actions.length - 1))
      : 0
  return { frames, start, node, screen, flows, actions, index, action: actions[index] }
}

export function useDesignStudio(tab: Tab) {
  const store = tab.store
  const design = computed(() => !!stageHost && store.state.documentKind === 'design')
  const wiring = ref(false)
  const choosing = ref(false)
  const welcome = ref(true)
  const preview = ref<{ id: string; save: boolean }>()
  const picker = computed(() => {
    if (!design.value || store.state.preparation || !resolveEditorProfile(store.state).edits)
      return false
    void store.state.sceneVersion
    return (
      choosing.value ||
      (welcome.value &&
        store.state.activeTool === 'SELECT' &&
        !store.graph.getNode(store.state.currentPageId)?.childIds.length)
    )
  })
  function dismiss() {
    choosing.value = false
    welcome.value = false
  }
  function showPicker() {
    if (picker.value) dismiss()
    else choosing.value = true
  }
  async function play(id?: string, save = false) {
    if (!(await whenDocumentOpened(store)) || tab.id !== getActiveTabId()) return
    const first = id ?? flowContext(store).start?.id
    if (!first) {
      choosing.value = true
      return
    }
    dismiss()
    preview.value = { id: first, save }
  }
  onStageCommand(({ command, tab: id }) => {
    if (!design.value || id !== tab.id || getActiveTabId() !== id || preview.value) return
    if (command === 'component-preview') {
      dismiss()
      store.togglePlay()
      return
    }
    if (command === 'toggle-ui') store.state.showUI = !store.state.showUI
    if (command === 'preview-design' && resolveEditorProfile(store.state).live) {
      store.stopPlay()
      return
    }
    if (command === 'preview-design' || command === 'export-flow')
      play(undefined, command === 'export-flow')
    if (command === 'design-prototype') {
      store.state.showUI = true
      wiring.value = !wiring.value
    }
    if (command === 'add-screen') {
      store.state.showUI = true
      choosing.value = true
    }
  })
  watch(
    () => [store.state.currentPageId, store.state.activeTool],
    () => {
      if (design.value) {
        dismiss()
        preview.value = undefined
      }
    }
  )
  onDeactivated(() => {
    preview.value = undefined
    choosing.value = false
  })
  return { design, wiring, preview, picker, play, showPicker, dismiss }
}
