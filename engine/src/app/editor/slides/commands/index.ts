import { matchesKeyboardEvent } from '@tanstack/hotkeys'
import { computed, provide, type Ref } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'
import type { VectorNetwork } from '@open-pencil/scene-graph'
import { formatShortcutKeys } from '@open-pencil/vue/editor/commands'
import { isInputElement } from '@open-pencil/vue/editor/keyboard'
import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'
import { useOpenOverlays } from '@open-pencil/vue/lifecycle/overlays'

import { useEditorStore } from '@/app/editor/active-store'
import { createCanvasMenuActions } from '@/app/editor/canvas/menu/actions'
import { stageAction, stageError } from '@/app/stage/session'

import { splitTarget, vectorTarget } from '../vector/actions'
import { cutPath } from '../vector/cut'
import { showVectorDialog } from '../vector/dialog'
import { removalTargets, removeAutoLayout } from './auto-layout'
import { registerSlideShortcuts } from './keys'
import { useLayoutMenu } from './layout'
import { commandKey, divider, leaves, menuAction as bind, type SlideCommands } from './model'
import { endpoints, heal, join, merge, reverse, simplify } from './paths'
import { usePreferencesMenu, navigationKey } from './preferences'
import { editPaint, matchInSlide, matches, canMatch } from './selections'
import { useTextMenu } from './typography'

const textInputActions = new Set([
  'slides-weightUp',
  'slides-weightDown',
  'slides-indentMore',
  'slides-indentLess',
  'slides-strike',
  'slides-size-up',
  'slides-size-down',
  'slides-leading-up',
  'slides-leading-down',
  'slides-space-up',
  'slides-space-down',
  'slides-center',
  'slides-left',
  'slides-right',
  'slides-justify'
])
export function provideSlideCommands(
  tabId: string,
  minimized: Ref<boolean>,
  labels: Ref<boolean>,
  outlines: Ref<boolean>
) {
  const store = useEditorStore()
  const t = useMessages('slideCommands')
  const vectorOps = useMessages('vectorOps')
  const slides = useMessages('slides')
  const overlays = useOpenOverlays()
  const textMenu = useTextMenu()
  const layoutMenu = useLayoutMenu()
  const layer = useMessages('slideLayer')
  const preferencesMenu = usePreferencesMenu(store)
  const copy = createCanvasMenuActions(
    store,
    computed(() => store.state.selectedIds)
  )

  function modifyPath(action: (net: VectorNetwork, selected: Set<number>) => VectorNetwork | null) {
    const es = store.getNodeEditState()
    if (!es) return
    const next = action(store.getLiveNetwork(es), es.selectedVertexIndices)
    if (!next) return
    store.nodeEditPushHistory()
    store.setNodeEditNetwork(es, next)
    es.selectedVertexIndices = new Set()
    es.selectedHandles = new Set()
    es.selectedSegmentIndices = new Set()
    es.selectedRegions = new Set()
    store.commitNodeEditChanges()
    store.requestRender()
  }

  const model = useSceneComputed<SlideCommands>(() => {
    const l = t.value
    const state = store.state
    const profile = resolveEditorProfile(state)
    const canEdit = profile.edits && profile.layerEdits === 'all' && !state.presentation
    const selected = store.getSelectedNodes()
    const first = selected.at(0)
    const slideId =
      state.focusedSlideId ??
      (first && store.graph.closest(first.id, (n) => n.type === 'SLIDE')?.id)
    const slide = slideId ? store.graph.getNode(slideId) : undefined
    const targets = selected.filter(
      (n) =>
        !['CANVAS', 'DOCUMENT', 'SLIDE', 'SLIDE_GRID', 'SLIDE_ROW'].includes(n.type) &&
        !store.graph.closest(n.id, (parent) => parent.locked || parent.internalOnly)
    )
    const ids = targets.map((n) => n.id)
    const editable = canEdit && ids.length > 0 && !state.nodeEditState
    const paint = targets.filter((n) => n.type !== 'GROUP')
    const match = targets[0]
    const preferences = preferencesMenu()
    const edit: MenuEntry[] = [
      {
        label: l.copyAs,
        menuId: 'slides-copyAs',
        disabled: !first,
        sub: [
          bind(
            'copyText',
            l.copyText,
            () =>
              void copy
                .clipboardWrite(store.copySelectionAsText(copy.ids()), 'text')
                .catch(stageError),
            !!first
          ),
          bind(
            'copyPNG',
            l.copyPNG,
            () => void copy.copyAsPNG().catch(stageError),
            !!first,
            'Mod+Shift+C'
          )
        ]
      },
      bind(
        'selectMatching',
        l.selectMatching,
        () => matchInSlide(store, match, 'selectMatching'),
        !!match,
        'Mod+Alt+A'
      ),
      bind('none', l.selectNone, () => store.select([]), !!first, 'Escape'),
      {
        label: l.selectSame,
        menuId: 'slides-selectSame',
        disabled: !match,
        sub: matches.map((kind) =>
          bind(kind, l[kind], () => matchInSlide(store, match, kind), canMatch(store, match, kind))
        )
      }
    ]
    const view: MenuEntry[] = [
      {
        ...bind(
          'labels',
          l.labels,
          () => {
            labels.value = !labels.value
          },
          true
        ),
        checked: labels.value,
        onCheckedChange: (value) => {
          labels.value = value
        }
      },
      {
        ...bind(
          'outlines',
          l.outlines,
          () => {
            outlines.value = !outlines.value
          },
          true,
          'Mod+Y'
        ),
        checked: outlines.value,
        onCheckedChange: (value) => {
          outlines.value = value
        }
      },
      divider,
      bind(
        'minimize',
        minimized.value ? l.restore : l.minimize,
        () => {
          state.showUI = true
          minimized.value = !minimized.value
        },
        true,
        'Mod+Shift+\\'
      ),
      bind(
        'hide',
        state.showUI ? l.hide : l.show,
        () => {
          state.showUI = !state.showUI
        },
        true,
        'Mod+\\'
      ),
      bind('design', slides.value.designMode, () => void stageAction('design'), true, 'Shift+D')
    ]
    const removal = editable ? removalTargets(store) : undefined
    const label = removal?.parent ? layer.value.removeParentLayout : layer.value.removeLayout
    const removeAction = removal
      ? bind('removeAutoLayout', label, () => removeAutoLayout(store, label), true, 'Alt+Shift+A')
      : undefined
    const object: MenuEntry[] = [
      ...(removeAction ? [removeAction] : []),
      ...layoutMenu(targets, editable && selected.length === targets.length),
      bind('rotateRight', l.rotateRight, () => store.rotateNodes(ids, -90), editable),
      bind('rotateLeft', l.rotateLeft, () => store.rotateNodes(ids, 90), editable),
      bind('rotateHalf', l.rotateHalf, () => store.rotateNodes(ids, 180), editable),
      divider,
      bind(
        'removeFill',
        l.removeFill,
        () => editPaint(store, paint, 'removeFill', l.removeFill),
        editable && paint.some((n) => n.fills.length),
        'Alt+/'
      ),
      bind(
        'removeStroke',
        l.removeStroke,
        () => editPaint(store, paint, 'removeStroke', l.removeStroke),
        editable && paint.some((n) => n.strokes.length),
        'Shift+/'
      ),
      bind(
        'swap',
        l.swap,
        () => editPaint(store, paint, 'swap', l.swap),
        editable && paint.some((n) => n.fills.length || n.strokes.length),
        'Shift+X'
      ),
      divider,
      bind(
        'cover',
        l.cover,
        () => {
          if (slide) store.setDocumentThumbnailNode(slide.id)
        },
        canEdit && !!slide && slide.id !== store.getDocumentThumbnail()
      ),
      bind(
        'resetCover',
        l.resetCover,
        () => store.setDocumentThumbnailNode(null),
        canEdit && !!store.getDocumentThumbnail()
      ),
      bind(
        'clearSlide',
        l.clearSlide,
        () => {
          if (!slide) return
          const ids = store.graph
            .getChildren(slide.id)
            .filter((n) => !n.locked)
            .map((n) => n.id)
          if (!ids.length) return
          store.select(ids)
          store.deleteSelected()
          store.select([slide.id])
        },
        canEdit && !!slide && !slide.locked && !!slide.childIds.length
      )
    ]
    const text = textMenu(canEdit, editable)
    const es = store.getNodeEditState()
    if (es) void state.renderVersion
    const path = canEdit && profile.pathEdits === 'all' && !!es
    const two = !!(path && es && endpoints(es, es.selectedVertexIndices))
    const points = es?.selectedVertexIndices.size ?? 0
    const canVector = !!(
      canEdit &&
      profile.pathEdits === 'all' &&
      !state.editingTextId &&
      !es?.keepOpen &&
      targets.length > 0 &&
      targets.length === selected.length &&
      targets.every((node) => vectorTarget(store.graph, node))
    )
    const canSplit =
      canVector &&
      targets.every((n) => n.type === 'VECTOR') &&
      !!(points || es?.selectedSegmentIndices.size || targets.some(splitTarget))
    const vector: MenuEntry[] = [
      bind(
        'editPath',
        es ? l.exitPath : l.editPath,
        () => {
          if (es) store.exitNodeEditMode(true)
          else if (first) store.enterNodeEditMode(first.id)
        },
        canEdit && (!!es || (first?.type === 'VECTOR' && selected.length === 1))
      ),
      divider,
      bind('join', l.join, () => modifyPath(join), two, 'Mod+J'),
      bind(
        'smooth',
        l.smooth,
        () => modifyPath((net, s) => join(net, s, true)),
        two,
        'Mod+Shift+J'
      ),
      bind('merge', l.merge, () => modifyPath(merge), two),
      bind(
        'split',
        l.split,
        () => modifyPath((net, s) => cutPath(net, s, [])),
        path && points === 1
      ),
      bind(
        'heal',
        l.heal,
        () => modifyPath(heal),
        path && points > 0 && (es?.vertices.length ?? 0) > 2,
        'Shift+Backspace'
      ),
      bind(
        'splitVector',
        vectorOps.value.split,
        () => showVectorDialog(tabId, store.graph, 'split'),
        canSplit
      ),
      bind(
        'simplifyVector',
        vectorOps.value.simplify,
        () => showVectorDialog(tabId, store.graph, 'simplify'),
        canVector && targets.every((n) => n.type === 'VECTOR')
      ),
      bind('simplify', l.simplify, () => modifyPath(simplify), path),
      bind(
        'offsetVector',
        vectorOps.value.offset,
        () => showVectorDialog(tabId, store.graph, 'offset'),
        canVector
      ),
      bind('reverse', l.reverse, () => modifyPath(reverse), path)
    ]
    const commands = leaves([...text, ...view, ...vector, ...object, ...edit, ...preferences])
      .filter((m) => !m.disabled && m.action)
      .map((m) => ({
        id: m.menuId ?? m.label,
        label: m.label,
        onSelect: m.action,
        shortcut: m.paletteShortcut ? { keys: formatShortcutKeys(m.paletteShortcut) } : undefined
      }))
    return {
      edit,
      object,
      text,
      view,
      vector,
      commands,
      preferences,
      removeAutoLayout: removeAction
    }
  })
  provide(commandKey, model)
  registerSlideShortcuts(tabId, (e) => {
    if (
      e.isComposing ||
      e.defaultPrevented ||
      store.state.presentation ||
      overlays?.holdsKeys() ||
      (!store.state.editingTextId && isInputElement(e.target))
    )
      return
    if (!store.state.editingTextId && navigationKey(store, e)) {
      e.preventDefault()
      e.stopImmediatePropagation()
      return
    }
    if (!e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey) return
    if (!store.state.editingTextId && e.key === 'Enter') {
      const presentation = matchesKeyboardEvent(e, 'Mod+Alt+Shift+Enter')
        ? 'notes'
        : matchesKeyboardEvent(e, 'Mod+Alt+Enter') || matchesKeyboardEvent(e, 'Mod+Enter')
          ? 'present'
          : matchesKeyboardEvent(e, 'Mod+Shift+Enter')
            ? 'present-all'
            : null
      if (presentation) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (!e.repeat) void stageAction(presentation)
        return
      }
    }
    if (
      !store.state.editingTextId &&
      matchesKeyboardEvent(e, 'Mod+Backspace') &&
      store.canUngroupSelection() &&
      resolveEditorProfile(store.state).edits
    ) {
      e.preventDefault()
      e.stopImmediatePropagation()
      store.ungroupSelected()
      return
    }
    const groups = model.value
    const actions = leaves([
      ...groups.view,
      ...groups.vector,
      ...groups.text,
      ...groups.edit,
      ...groups.object
    ])
    for (const action of actions) {
      if (!action.paletteShortcut || !action.action || action.disabled) continue
      if (store.state.editingTextId && !textInputActions.has(action.menuId ?? '')) continue
      if (!matchesKeyboardEvent(e, action.paletteShortcut)) continue
      e.preventDefault()
      e.stopImmediatePropagation()
      try {
        action.action()
      } catch (error) {
        stageError(error)
      }
      break
    }
  })
  return model
}
