import type { FigmaInstanceNode } from '@open-pencil/core/figma-api'
import type { SceneNode } from '@open-pencil/scene-graph'
import { groupFitChanges } from '@open-pencil/scene-graph/group-bounds'
import {
  aspectRatioLockEditable,
  axisSizingUpdates,
  layoutSizingOptions,
  lockedAspectRatioTarget,
  type LayoutSizingAxis
} from '@open-pencil/scene-graph/layout'
import {
  canCreateSlot,
  ownsSlotContent,
  slotOwner,
  slotPropertyId,
  slotScope
} from '@open-pencil/scene-graph/slots'
import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'
import { useMessages } from '@open-pencil/vue/i18n'

import { makeFigmaFromStore } from '@/app/automation/bridge/figma-factory'
import { useEditorStore } from '@/app/editor/active-store'
import { stageError } from '@/app/stage/session'

import { slideLayoutContainers as containers } from './auto-layout'
import { divider, menuAction as bind } from './model'

export function useLayoutMenu() {
  const t = useMessages('slideCommands')
  const commands = useMessages('commands')
  const store = useEditorStore()
  return (selection: SceneNode[], enabled: boolean): MenuEntry[] => {
    const l = t.value,
      c = commands.value,
      graph = store.graph
    const nodes = enabled ? selection : []
    const one = nodes.length === 1 ? nodes[0] : undefined
    const first = nodes.at(0)
    const writable = nodes.filter(
      (n) => slotScope(graph, n.id).kind !== 'locked' || n.type === 'INSTANCE'
    )
    const siblings =
      !!first &&
      writable.length === nodes.length &&
      nodes.every((n) => n.parentId === first.parentId)
    const fits = writable.filter((n) => containers.has(n.type) && n.childIds.length > 0)
    const ratios = writable.filter((n) => aspectRatioLockEditable(graph, n))
    const unlock = ratios.every((n) => n.targetAspectRatio !== null)
    const ratioName = unlock && ratios.length ? l.unlockRatio : l.lockRatio
    const batch = (label: string, action: () => void) => {
      store.undo.runBatch(label, action)
      store.requestRender()
    }
    function resize() {
      batch(l.resizeFit, () => {
        for (const n of fits) {
          if (n.layoutMode !== 'NONE') {
            for (const axis of ['HORIZONTAL', 'VERTICAL'] as const)
              store.updateNodeWithUndo(n.id, axisSizingUpdates(graph, n, axis, 'HUG'), l.resizeFit)
            continue
          }
          const changes = groupFitChanges(graph, n, graph.getChildren(n.id))
          if (changes)
            store.recordEdit({ label: l.resizeFit, selection: 'keep' }, () => {
              for (const [id, change] of changes) graph.updateNode(id, change)
            })
        }
      })
    }
    const size = (
      id: 'hugWidth' | 'hugHeight' | 'fillWidth' | 'fillHeight',
      axis: LayoutSizingAxis,
      mode: 'HUG' | 'FILL'
    ) => {
      const list = writable.filter((n) => layoutSizingOptions(graph, n).includes(mode))
      return bind(
        id,
        l[id],
        () =>
          batch(l[id], () => {
            for (const n of list)
              store.updateNodeWithUndo(n.id, axisSizingUpdates(graph, n, axis, mode), l[id])
          }),
        list.length > 0
      )
    }
    function removeLayouts() {
      const ids = new Set<string>()
      const visit = (node: SceneNode) => {
        if (node.locked || node.type === 'INSTANCE' || node.internalOnly) return
        for (const child of graph.getChildren(node.id)) visit(child)
        if (node.layoutMode !== 'NONE') ids.add(node.id)
      }
      writable.forEach(visit)
      batch(l.removeLayout, () => {
        for (const id of ids) store.setLayoutMode(id, 'NONE')
      })
    }
    const component = one ? slotOwner(graph, one) : undefined
    const slot = one && slotPropertyId(one)
    const instanceNodes = nodes.filter((n) => n.type === 'INSTANCE' && n.componentId)
    const canSlot = !!(one && canCreateSlot(graph, one))
    const canWrap = siblings && !!first && !!slotOwner(graph, first)
    const canReset = !!(one && slot && ownsSlotContent(graph, one))
    const canGo = !!(one?.type === 'INSTANCE' && one.componentId)
    async function focusMain() {
      if (!one || !canGo) return
      const main = graph.getMainComponent(one.id)
      const slide = main && graph.closest(main.id, (n) => n.type === 'SLIDE')
      if (slide && store.state.focusedSlideId && store.state.focusedSlideId !== slide.id)
        store.focusSlide(slide.id)
      if (!main) return
      if (main.librarySource?.readOnly) await store.goToMainComponent()
      else await store.focusComponent(main.id)
    }
    return [
      {
        label: l.layoutTools,
        menuId: 'slides-layout-tools',
        sub: [
          bind(
            'addLayout',
            c.addAutoLayout,
            () => {
              if (one && containers.has(one.type)) store.setLayoutMode(one.id, 'VERTICAL')
              else store.wrapInAutoLayout()
            },
            siblings && !(one && containers.has(one.type) && one.layoutMode !== 'NONE')
          ),
          bind(
            'removeLayout',
            l.removeLayout,
            removeLayouts,
            writable.some(
              (n) => n.type !== 'INSTANCE' && (n.layoutMode !== 'NONE' || n.childIds.length > 0)
            )
          ),
          divider,
          bind(
            'aspect',
            ratioName,
            () =>
              batch(ratioName, () => {
                for (const n of ratios)
                  store.updateNodeWithUndo(
                    n.id,
                    {
                      targetAspectRatio: unlock ? null : lockedAspectRatioTarget(n.width, n.height)
                    },
                    ratioName
                  )
              }),
            ratios.length > 0
          ),
          bind('resizeFit', l.resizeFit, resize, !!fits.length, 'Mod+Alt+Shift+R'),
          divider,
          size('hugWidth', 'HORIZONTAL', 'HUG'),
          size('hugHeight', 'VERTICAL', 'HUG'),
          size('fillWidth', 'HORIZONTAL', 'FILL'),
          size('fillHeight', 'VERTICAL', 'FILL')
        ]
      },
      {
        label: l.slots,
        menuId: 'slides-slots',
        sub: [
          bind(
            'toSlot',
            l.toSlot,
            () => {
              if (one) store.convertToSlot(one.id)
            },
            canSlot
          ),
          bind(
            'toFrame',
            l.toFrame,
            () => {
              if (slot && component) store.removeSlot(component.id, slot)
            },
            !!(slot && component)
          ),
          bind(
            'slotWrap',
            l.slotWrap,
            () =>
              batch(l.slotWrap, () => {
                const id = store.wrapInAutoLayout()
                if (id) {
                  store.convertToSlot(id)
                  store.select([id])
                }
              }),
            canWrap
          ),
          bind(
            'resetSlot',
            l.resetSlot,
            () => {
              if (one) store.resetSlot(one.id)
            },
            canReset
          )
        ]
      },
      bind(
        'resetInstance',
        l.resetInstance,
        () => {
          const api = makeFigmaFromStore(store)
          store.recordEdit({ label: l.resetInstance, selection: 'keep' }, () => {
            for (const n of instanceNodes)
              (api.wrapNode(n.id) as FigmaInstanceNode).removeOverrides()
          })
          store.requestRender()
        },
        instanceNodes.length > 0
      ),
      bind(
        'goMain',
        c.goToMainComponent,
        () => void focusMain().catch(stageError),
        canGo,
        'Control+Alt+Meta+K'
      ),
      divider
    ]
  }
}
