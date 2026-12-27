import { clamp } from 'es-toolkit/math'
import * as v from 'valibot'

import type { SceneNode } from '@open-pencil/scene-graph'
import {
  readLayerLink,
  triggerOf,
  triggerFromNative,
  type PrototypeAction
} from '@open-pencil/scene-graph/slides'

import { linkedActions, screenOptions } from '@/app/editor/design/flow'

const idSchema = v.pipe(
  v.object({ sessionID: v.number(), localID: v.number() }),
  v.transform((value) => String(value.sessionID) + ':' + String(value.localID))
)
const secondsSchema = v.optional(v.pipe(v.number(), v.finite()))
const pointSchema = v.optional(v.object({ x: v.number(), y: v.number() }))
const interactionSchema = v.object({
  isDeleted: v.optional(v.boolean()),
  event: v.object({
    interactionType: v.string(),
    keyTrigger: v.optional(v.object({ keyCodes: v.array(v.number()) })),
    transitionTimeout: secondsSchema
  }),
  actions: v.array(v.unknown())
})
const actionSchema = v.object({
  connectionType: v.picklist(['BACK', 'CLOSE', 'INTERNAL_NODE']),
  transitionNodeID: v.optional(idSchema),
  navigationType: v.optional(v.picklist(['NAVIGATE', 'OVERLAY', 'SWAP', 'SCROLL_TO']), 'NAVIGATE'),
  transitionType: v.optional(v.string(), 'INSTANT_TRANSITION'),
  transitionDuration: secondsSchema,
  transitionTimeout: secondsSchema,
  transitionPreserveScroll: v.optional(v.boolean()),
  overlayRelativePosition: pointSchema,
  extraScrollOffset: pointSchema,
  easingType: v.optional(v.string(), 'INOUT_CUBIC')
})

export interface Reaction {
  target?: string
  motion: Omit<PrototypeAction, 'points' | 'target' | 'label'>
}

type SourceAction = v.InferOutput<typeof actionSchema>
function kind(a: SourceAction): PrototypeAction['kind'] {
  if (a.connectionType === 'CLOSE') return 'close'
  if (a.connectionType === 'BACK') return 'back'
  if (a.navigationType === 'OVERLAY') return 'open'
  if (a.navigationType === 'SWAP') return 'swap'
  return a.navigationType === 'SCROLL_TO' ? 'scroll' : 'go'
}
function effect(t: string): PrototypeAction['effect'] {
  if (t === 'SMART_ANIMATE' || t === 'MAGIC_MOVE') return 'smart'
  if (t === 'INSTANT_TRANSITION') return 'cut'
  if (t.startsWith('PUSH_')) return 'push'
  if (t.includes('_OUT_TO_')) return 'out'
  return t.includes('_FROM_') ? 'slide' : 'fade'
}
function direction(t: string): PrototypeAction['direction'] {
  if (t.endsWith('_RIGHT')) return 'right'
  if (t.endsWith('_TOP')) return 'top'
  return t.endsWith('_BOTTOM') ? 'bottom' : 'left'
}
function easing(t: string): PrototypeAction['easing'] {
  if (t.includes('SPRING')) return 'spring'
  if (t === 'LINEAR') return 'linear'
  if (t.startsWith('IN_')) return 'in'
  return t.startsWith('OUT_') ? 'out' : 'both'
}
function animation(a: SourceAction, delay?: number): Reaction['motion'] {
  const p = a.overlayRelativePosition ?? a.extraScrollOffset
  return {
    kind: kind(a),
    delay: delay === undefined ? undefined : clamp(delay, 0.1, 600),
    direction: direction(a.transitionType),
    effect: effect(a.transitionType),
    seconds: clamp(a.transitionDuration ?? 0.3, 0, 10),
    easing: easing(a.easingType),
    preserveScroll: a.transitionPreserveScroll,
    x: p?.x,
    y: p?.y
  }
}

export function startingFlow(node: SceneNode) {
  if (screenOptions(node)?.start) return node.name.slice(0, 160)
  const flow = v.safeParse(
    v.object({ name: v.optional(v.string(), '') }),
    node.source.fig.rawNodeFields.prototypeStartingPoint
  )
  return flow.success ? flow.output.name.slice(0, 160) : undefined
}

export function startingFrame(page: SceneNode) {
  const first = v.safeParse(idSchema, page.source.fig.rawNodeFields.prototypeStartNodeID)
  return first.success ? first.output : undefined
}

/** Only a local action can enter the graph. External links, variables and
 * arbitrary conditions stay in the source file. Resolve action groups in order. */
export function reactions(node: SceneNode): Reaction[] {
  const own = linkedActions(node)
  if (own)
    return own.flatMap((action) => {
      const { target, ...motion } = action
      if (!target && action.kind !== 'back' && action.kind !== 'close') return []
      const trigger = triggerOf(action)
      return [
        {
          target,
          motion: {
            ...motion,
            trigger,
            easing: motion.easing ?? 'both',
            delay: trigger === 'time' ? (motion.delay ?? 0.8) : undefined
          }
        }
      ]
    })
  const saved = node.source.fig.rawNodeFields.prototypeInteractions
  const output: Reaction[] = []
  if (Array.isArray(saved)) for (const raw of saved) appendInteraction(raw, output)
  if (!output.length) {
    const link = readLayerLink(node)
    if (link?.type === 'NODE')
      output.push({
        target: link.value,
        motion: { kind: 'go', direction: 'left', effect: 'cut', seconds: 0, easing: 'linear' }
      })
  }
  return output
}

function singleKey(keys?: number[]) {
  if (keys?.length !== 1) return
  const key = keys[0]
  if (Number.isInteger(key) && key >= 1 && key <= 255) return key
}

function appendInteraction(raw: unknown, output: Reaction[]) {
  const event = v.safeParse(interactionSchema, raw)
  if (!event.success || event.output.isDeleted) return
  const code = triggerFromNative(event.output.event.interactionType)
  if (!code) return
  const key = singleKey(event.output.event.keyTrigger?.keyCodes)
  if (code === 'key' && !key) return
  for (const item of event.output.actions) {
    const parsed = v.safeParse(actionSchema, item)
    if (!parsed.success) continue
    const a = parsed.output
    if (a.connectionType === 'INTERNAL_NODE' && !a.transitionNodeID) continue
    const trigger = event.output.event
    const delay =
      trigger.interactionType === 'AFTER_TIMEOUT'
        ? (trigger.transitionTimeout ?? a.transitionTimeout ?? 0.8)
        : undefined
    output.push({
      target: a.connectionType === 'INTERNAL_NODE' ? a.transitionNodeID : undefined,
      motion: { ...animation(a, delay), trigger: code, key: code === 'key' ? key : undefined }
    })
  }
}
