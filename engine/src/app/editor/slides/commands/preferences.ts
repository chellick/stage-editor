import { matchesKeyboardEvent } from '@tanstack/hotkeys'
import { useLocalStorage } from '@vueuse/core'
import type { Ref } from 'vue'

import { resolveEditorProfile, type Editor } from '@open-pencil/core'
import { getAxisAlignedWorldBounds } from '@open-pencil/scene-graph/coordinate'
import { computeBounds } from '@open-pencil/scene-graph/geometry'
import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'
import { useMessages } from '@open-pencil/vue/i18n'

import { setSnappingPreference } from '@/app/settings/preferences/apply'
import { stageAction } from '@/app/stage/session'

import { divider, menuAction } from './model'

const defaults = {
  keyZoom: false,
  invertZoom: false,
  ctrlMenu: false,
  numbers: true,
  rotation: false,
  wheelZoom: false,
  rightPan: false
}
type Preference = keyof typeof defaults
export const slidePreferences = useLocalStorage('stage:input', defaults, { mergeDefaults: true })

export function usePreferencesMenu(store: Editor) {
  const commands = useMessages('slideCommands')
  const menu = useMessages('menu')
  const settings = useMessages('settings')
  return (): MenuEntry[] => {
    const l = commands.value
    const pixel = store.state.snappingPreferences.pixelGrid
    const toggle = (key: Preference, checked: boolean) => {
      slidePreferences.value = { ...slidePreferences.value, [key]: checked }
    }
    const option = (key: Preference): MenuEntry => {
      const checked = slidePreferences.value[key] === true
      return {
        ...menuAction(key, l[key], () => toggle(key, !checked), true),
        checked,
        onCheckedChange: (value) => toggle(key, value)
      }
    }
    return [
      {
        ...menuAction(
          'pixel',
          menu.value.snapToPixelGrid,
          () => setSnappingPreference('pixelGrid', !pixel),
          true,
          "Mod+Shift+'"
        ),
        checked: pixel,
        onCheckedChange: (value) => setSnappingPreference('pixelGrid', value)
      },
      option('keyZoom'),
      option('invertZoom'),
      option('ctrlMenu'),
      option('numbers'),
      option('rotation'),
      option('wheelZoom'),
      option('rightPan'),
      divider,
      menuAction('input-settings', settings.value.title, () => void stageAction('settings'), true),
      menuAction('nudge', l.nudge, () => void stageAction('nudge'), true)
    ]
  }
}

export function ignoreOpacityKeys(e: KeyboardEvent) {
  return (
    !slidePreferences.value.numbers &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    !e.shiftKey &&
    /^[0-9]$/.test(e.key)
  )
}

/** The keyboard leaves the centre of a visible selection at the same screen point. */
export function navigationKey(store: Editor, e: KeyboardEvent) {
  const preferences = slidePreferences.value
  if (preferences.keyZoom && store.state.selectedIds.size) {
    const plus =
      matchesKeyboardEvent(e, 'Mod+=') ||
      matchesKeyboardEvent(e, 'Mod+Shift+=') ||
      matchesKeyboardEvent(e, 'Shift+=')
    const minus = matchesKeyboardEvent(e, 'Mod+-') || matchesKeyboardEvent(e, '-')
    if (plus || minus) {
      const nodes = store.getSelectedNodes()
      if (!nodes.length) return false
      const { x, y, width, height } = computeBounds(
        nodes.map((n) => getAxisAlignedWorldBounds(n, store.graph))
      )
      const { zoom, panX, panY } = store.state
      const origin = { x: (x + width / 2) * zoom + panX, y: (y + height / 2) * zoom + panY }
      const size = store.getViewportSize()
      if (origin.x < 0 || origin.x > size.width || origin.y < 0 || origin.y > size.height)
        return false
      store.applyZoom(plus ? -100 : 100, origin.x, origin.y)
      return true
    }
  }
  if (
    preferences.rotation &&
    e.altKey &&
    (e.metaKey || e.ctrlKey) &&
    (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
    !store.state.nodeEditState
  ) {
    const profile = resolveEditorProfile(store.state)
    if (!profile.edits || profile.layerEdits !== 'all') return false
    const nodes = store
      .getSelectedNodes()
      .filter(
        (n) =>
          !['CANVAS', 'DOCUMENT', 'SLIDE', 'SLIDE_GRID', 'SLIDE_ROW'].includes(n.type) &&
          !store.graph.closest(n.id, (parent) => parent.locked || parent.internalOnly)
      )
    if (!nodes.length) return false
    store.rotateNodes(
      nodes.map((n) => n.id),
      (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 15 : 1)
    )
    return true
  }
  return false
}

/** Chromium on macOS opens the context menu on press. Defer it until release
 * for two-button navigation, while keeping an ordinary right click available. */
export function slideMouseNavigation(
  store: Editor,
  canvas: Ref<HTMLCanvasElement | null>,
  select: (e: MouseEvent) => void
) {
  let drag: { id: number; x: number; y: number; moved: boolean } | undefined
  let suppressUntil = 0
  let replay = false
  const enabled = () => store.state.documentKind === 'slides' && !store.state.presentation
  function cancel(e: Event) {
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  function show(e: MouseEvent) {
    replay = true
    try {
      canvas.value?.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          button: 2,
          clientX: e.clientX,
          clientY: e.clientY,
          view: window
        })
      )
    } finally {
      replay = false
    }
  }
  function down(e: PointerEvent) {
    if (!enabled() || e.target !== canvas.value || e.pointerType !== 'mouse') return
    const { rightPan, ctrlMenu } = slidePreferences.value
    if (e.ctrlKey && e.button === 0 && ctrlMenu) {
      cancel(e)
      suppressUntil = performance.now() + 400
      show(e)
      return
    }
    if (!rightPan || e.button !== 2) return
    cancel(e)
    canvas.value?.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
  }
  function move(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return
    cancel(e)
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    if (!drag.moved && Math.hypot(dx, dy) < 3) return
    drag.moved = true
    drag.x = e.clientX
    drag.y = e.clientY
    store.pan(dx, dy)
  }
  function up(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return
    cancel(e)
    const click = !drag.moved && e.type === 'pointerup'
    drag = undefined
    suppressUntil = performance.now() + 130
    if (canvas.value?.hasPointerCapture(e.pointerId))
      canvas.value.releasePointerCapture(e.pointerId)
    if (click) show(e)
  }
  function context(e: MouseEvent) {
    if (
      enabled() &&
      !replay &&
      e.target === canvas.value &&
      (drag || performance.now() < suppressUntil || (e.ctrlKey && !slidePreferences.value.ctrlMenu))
    ) {
      cancel(e)
      return
    }
    select(e)
  }
  return { down, move, up, context }
}
