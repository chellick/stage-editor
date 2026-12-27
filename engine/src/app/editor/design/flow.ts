import * as v from 'valibot'

import type { SceneNode } from '@open-pencil/scene-graph'
import {
  designActions,
  flowSchema,
  flowsSchema,
  triggerOf,
  triggerFromNative,
  readLayerLink,
  withLayerLink,
  type Flow
} from '@open-pencil/scene-graph/slides'
import { messageStores } from '@open-pencil/vue/i18n'

import type { EditorStore } from '@/app/editor/active-store'
import { canEditMedia } from '@/app/editor/slides/media/actions'
import { readField, withField } from '@/app/editor/slides/metadata'

const actionKey = 'flow-v1'
const optionsKey = 'screen-v1'
const optionsSchema = v.object({ start: v.optional(v.boolean()), scroll: v.optional(v.boolean()) })
type Options = v.InferOutput<typeof optionsSchema>

export function connection(target?: string): Flow {
  return { kind: 'go', target, effect: 'cut', direction: 'right', seconds: 0.3 }
}
export function linkedActions(node: SceneNode): Flow[] | undefined {
  const multiple = designActions(node)
  if (multiple) return multiple
  const old = readField(node, actionKey, flowSchema)
  return old ? [old] : undefined
}
export function screenOptions(node: SceneNode) {
  return readField(node, optionsKey, optionsSchema)
}
export function needsTarget(kind: Flow['kind']) {
  return kind !== 'back' && kind !== 'close'
}

export function screens(store: EditorStore) {
  const found: SceneNode[] = []
  function visit(parent: string, depth: number) {
    if (depth > 128) return
    for (const n of store.graph.getChildren(parent)) {
      if (!n.visible || n.opacity <= 0) continue
      if (n.type === 'FRAME' || n.type === 'COMPONENT' || n.type === 'INSTANCE') {
        if (n.width >= 1 && n.height >= 1) found.push(n)
      } else if (n.childIds.length) visit(n.id, depth + 1)
    }
  }
  visit(store.state.currentPageId, 0)
  return found
}

const nativeActionSchema = v.object({
  connectionType: v.picklist(['INTERNAL_NODE', 'BACK', 'CLOSE']),
  navigationType: v.optional(v.picklist(['NAVIGATE', 'OVERLAY', 'SWAP'])),
  conditionalActions: v.optional(v.never()),
  transitionDurationVar: v.optional(v.never()),
  transitionPreserveScroll: v.optional(v.literal(false)),
  overlayRelativePosition: v.optional(v.never())
})
const editableInteractionSchema = v.object({
  event: v.object({
    interactionType: v.pipe(
      v.string(),
      v.check((name) => !!triggerFromNative(name))
    ),
    keyTrigger: v.optional(v.object({ keyCodes: v.strictTuple([v.number()]) })),
    transitionTimeoutVar: v.optional(v.never())
  }),
  actions: v.pipe(v.array(nativeActionSchema), v.minLength(1))
})
export function canConnect(store: EditorStore, node: SceneNode) {
  if (!canEditMedia(store, node) || readLayerLink(node)?.type === 'URL') return false
  const saved = node.source.fig.rawNodeFields.prototypeInteractions
  return saved === undefined || v.is(v.array(editableInteractionSchema), saved)
}

export function writeFlow(store: EditorStore, node: SceneNode, value: Flow | Flow[] | null) {
  const list = Array.isArray(value) ? value : []
  if (value && !Array.isArray(value)) list.push(value)
  const actions = list.length ? v.parse(flowsSchema, list) : null
  const click = actions?.filter((a) => triggerOf(a) === 'click')
  const single = click?.length === 1 ? click[0] : undefined
  const link =
    single?.kind === 'go' && single.target ? { type: 'NODE' as const, value: single.target } : null
  const clean = withField(node, actionKey, null)
  const pluginData = withLayerLink(
    { pluginData: withField({ pluginData: clean }, 'flow-v2', actions) },
    link
  )
  const raw = node.source.fig.rawNodeFields
  if (Array.isArray(raw.prototypeInteractions) && raw.prototypeInteractions.length) {
    const rawNodeFields = { ...raw }
    delete rawNodeFields.prototypeInteractions
    store.graph.updateNode(node.id, {
      pluginData,
      source: { ...node.source, fig: { ...node.source.fig, rawNodeFields } }
    })
  } else store.graph.updateNode(node.id, { pluginData })
}

export function connect(store: EditorStore, node: SceneNode, actions: Flow[]) {
  if (!canConnect(store, node) || !store.graph.isWithin(node.id, store.state.currentPageId)) return
  store.recordEdit({ label: messageStores.stage.get().flowUndo, ownStep: true }, () =>
    writeFlow(store, node, actions)
  )
  store.requestRender()
}
export function changeScreen(store: EditorStore, node: SceneNode, patch: Options) {
  if (!canEditMedia(store, node)) return
  store.recordEdit({ label: messageStores.stage.get().flowUndo, ownStep: true }, () => {
    function change(target: SceneNode, properties: Options) {
      store.graph.updateNode(target.id, {
        pluginData: withField(target, optionsKey, { ...screenOptions(target), ...properties })
      })
    }
    if (patch.start)
      for (const other of screens(store)) {
        if (other.id !== node.id && screenOptions(other)?.start) change(other, { start: false })
      }
    change(node, patch)
  })
  store.requestRender()
}
