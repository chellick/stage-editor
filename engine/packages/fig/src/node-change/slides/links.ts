import * as v from 'valibot'

import type { NodeChange } from '@open-pencil/kiwi/fig/codec'
import { guidToString, isUnsetGuid } from '@open-pencil/kiwi/fig/guid'
import type { HyperlinkTarget, PluginDataEntry, SceneNode } from '@open-pencil/scene-graph'
import {
  designActions,
  triggerNames,
  triggerOf,
  type Flow,
  readLayerLink,
  withLayerLink
} from '@open-pencil/scene-graph/slides'

import {
  claimNewGuid,
  getOrCreateNodeGuid,
  type KiwiNodeChange,
  type SceneNodeToKiwiContext
} from '../export/context'
import { guidSchema } from './schema'

const clickSchema = v.looseObject({
  id: v.optional(guidSchema),
  event: v.looseObject({ interactionType: v.literal('ON_CLICK') }),
  isDeleted: v.optional(v.literal(false)),
  actions: v.strictTuple([
    v.looseObject({
      connectionType: v.picklist(['INTERNAL_NODE', 'URL']),
      navigationType: v.optional(v.literal('NAVIGATE')),
      transitionNodeID: v.optional(guidSchema),
      connectionURL: v.optional(v.string())
    })
  ])
})

function destination(
  action: v.InferOutput<typeof clickSchema>['actions'][0]
): HyperlinkTarget | null {
  if (
    action.connectionType === 'URL' &&
    action.connectionURL &&
    /^(?:https?:\/\/|mailto:)/i.test(action.connectionURL)
  )
    return { type: 'URL', value: action.connectionURL }
  if (
    action.connectionType === 'INTERNAL_NODE' &&
    action.transitionNodeID &&
    !isUnsetGuid(action.transitionNodeID)
  )
    return { type: 'NODE', value: guidToString(action.transitionNodeID) }
  return null
}

/** A prototype button is a single click with one navigation action. Leave
 * compound interactions, conditionals, overlays and media actions intact. */
function click(records: unknown) {
  if (!Array.isArray(records)) return
  for (const [index, entry] of records.entries()) {
    const parsed = v.safeParse(clickSchema, entry)
    if (!parsed.success) continue
    const link = destination(parsed.output.actions[0])
    if (link) return { index, record: parsed.output, link }
  }
}

export function linkMetadata(nc: NodeChange, pluginData: PluginDataEntry[]) {
  if (nc.type === 'SLIDE' || !nc.prototypeInteractions) return pluginData
  const link = click(nc.prototypeInteractions)?.link
  return link ? withLayerLink({ pluginData }, link) : pluginData
}

const easingNames = {
  both: 'INOUT_CUBIC',
  linear: 'LINEAR',
  in: 'IN_CUBIC',
  out: 'OUT_CUBIC',
  spring: 'GENTLE_SPRING'
}
function transition(action: Flow) {
  if (action.effect === 'smart') return 'SMART_ANIMATE'
  if (action.effect === 'fade') return 'DISSOLVE'
  if (action.effect === 'cut') return 'INSTANT_TRANSITION'
  return action.effect.toUpperCase() + '_FROM_' + action.direction.toUpperCase()
}
function serializeActions(
  context: SceneNodeToKiwiContext,
  actions: Flow[],
  counter: { value: number }
) {
  const events = new Map<
    string,
    {
      id: ReturnType<typeof claimNewGuid>
      event: Record<string, unknown>
      actions: unknown[]
      isDeleted: boolean
      stateManagementVersion: number
    }
  >()
  for (const a of actions) {
    const type = triggerOf(a)
    const delay = type === 'time' ? (a.delay ?? 0.8) : undefined
    const code = type === 'key' ? (a.key ?? 13) : undefined
    const key = [type, delay, code].join('/')
    const local = a.kind === 'close' || a.kind === 'back'
    const target = a.target && getOrCreateNodeGuid(context, a.target, counter)
    if (!local && !target) continue
    let row = events.get(key)
    if (!row) {
      const event: Record<string, unknown> = { interactionType: triggerNames[type] }
      if (delay !== undefined) event.transitionTimeout = delay
      if (code !== undefined) event.keyTrigger = { keyCodes: [code], triggerDevice: 'KEYBOARD' }
      row = {
        id: claimNewGuid(1, counter, context.assignedGuidValues),
        event,
        actions: [],
        isDeleted: false,
        stateManagementVersion: 1
      }
      events.set(key, row)
    }
    const nav = { go: 'NAVIGATE', open: 'OVERLAY', swap: 'SWAP', back: '', close: '' }
    const destination = local ? {} : { transitionNodeID: target, navigationType: nav[a.kind] }
    row.actions.push({
      connectionType: local ? a.kind.toUpperCase() : 'INTERNAL_NODE',
      ...destination,
      transitionType: transition(a),
      transitionDuration: a.seconds,
      easingType: easingNames[a.easing ?? 'both']
    })
  }
  return [...events.values()]
}

export function serializeButton(
  context: SceneNodeToKiwiContext,
  node: SceneNode,
  nc: KiwiNodeChange,
  counter: { value: number }
) {
  if (node.type === 'SLIDE') return
  const actions = designActions(node)
  if (actions) {
    const records = serializeActions(context, actions, counter)
    if (records.length) nc.prototypeInteractions = records
    else delete nc.prototypeInteractions
    return
  }
  const link = readLayerLink(node)
  const saved = node.source.fig.rawNodeFields.prototypeInteractions
  const before = click(saved)
  if (!link && !before) return
  const list: unknown[] = Array.isArray(saved) ? [...saved] : []
  if (before) list.splice(before.index, 1)
  const updated = buttonAction(context, link, before, counter)
  if (updated) {
    list.splice(before?.index ?? list.length, 0, {
      ...before?.record,
      id: before?.record.id ?? claimNewGuid(1, counter, context.assignedGuidValues),
      event: before?.record.event ?? { interactionType: 'ON_CLICK' },
      actions: [updated],
      isDeleted: false,
      stateManagementVersion: 1
    })
  }
  if (list.length) nc.prototypeInteractions = list
  else delete nc.prototypeInteractions
}

function urlAction(link: HyperlinkTarget | null) {
  if (link?.type === 'URL' && /^(?:https?:\/\/|mailto:)/i.test(link.value))
    return { connectionType: 'URL', connectionURL: link.value, openUrlInNewTab: true }
}

function buttonAction(
  context: SceneNodeToKiwiContext,
  link: HyperlinkTarget | null,
  before: ReturnType<typeof click>,
  counter: { value: number }
) {
  const target =
    link?.type === 'NODE' && context.graph.getNode(link.value)
      ? getOrCreateNodeGuid(context, link.value, counter)
      : undefined
  const action = target
    ? {
        connectionType: 'INTERNAL_NODE',
        navigationType: 'NAVIGATE',
        transitionNodeID: target,
        transitionType: 'INSTANT_TRANSITION'
      }
    : urlAction(link)
  if (action) {
    const same = before?.record.actions[0].connectionType === action.connectionType
    const existing = same ? before?.record.actions[0] : undefined
    const updated = target
      ? { ...existing, ...action, transitionType: existing?.transitionType ?? 'INSTANT_TRANSITION' }
      : { ...existing, ...action }
    return updated
  }
}
