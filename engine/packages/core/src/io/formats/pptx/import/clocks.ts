import { defaultLayerAnimation, type LayerAnimation } from '@open-pencil/scene-graph/slides'
import { easingPreset } from '@open-pencil/scene-graph/variables'

import {
  all,
  attr,
  child,
  children,
  find,
  num,
  path,
  yes,
  type Element,
  type Parent
} from '#core/io/formats/pptx/opc'

import type { SlideContext } from './context'
import { paragraphTargets } from './paragraph-builds'

function condition(clock: Parent) {
  const conditions = children(child(clock, 'stCondLst'), 'cond')
  const best = conditions.find((item) => attr(item, 'evt') === 'onBegin') ?? conditions[0]
  const click =
    attr(best, 'delay') === 'indefinite' || ['onNext', 'onClick'].includes(attr(best, 'evt'))
  return { click, delay: Math.max(0, num(best, 'delay')) }
}

interface Gate {
  click: boolean
  first: boolean
}
interface Effect {
  clock: Element
  offset: number
  gate?: Gate
}
function effects(root: Element) {
  const list: Effect[] = []
  function visit(wrapper: Element, offset: number, depth: number, gate?: Gate) {
    if (depth > 100) return
    const clock = child(wrapper, 'cTn')
    if (!clock) return
    const type = attr(clock, 'nodeType')
    if (type === 'interactiveSeq') return
    const kind = attr(clock, 'presetClass')
    const gateTime = condition(clock)
    const start = offset + gateTime.delay
    if (kind === 'entr' || kind === 'exit') {
      list.push({ clock, offset: start, gate })
      return
    }
    for (const node of children(child(clock, 'childTnLst'))) {
      if (type === 'mainSeq') {
        const boundary = condition(child(node, 'cTn'))
        visit(node, 0, depth + 1, { click: boundary.click, first: true })
      } else visit(node, start, depth + 1, gate)
    }
  }
  for (const node of children(path(root, 'timing', 'tnLst'))) visit(node, 0, 0)
  return list
}

function styleOf(clock: Element): LayerAnimation['style'] {
  if (find(clock, 'animRot')) return 'SPIN'
  if (find(clock, 'animScale') || num(clock, 'presetID') === 23) return 'ZOOM'
  if (num(clock, 'presetID') !== 2) return 'FADE'
  const dir = num(clock, 'presetSubtype')
  if (dir === 1) return 'SLIDE_FROM_TOP'
  if (dir === 2) return 'SLIDE_FROM_RIGHT'
  if (dir === 4) return 'SLIDE_FROM_BOTTOM'
  return 'SLIDE_FROM_LEFT'
}

function duration(clock: Element) {
  let longest = 0
  for (const part of all(clock, 'cTn')) {
    const ms = num(part, 'dur')
    if (ms <= 0) continue
    const speed = Math.max(1, num(part, 'spd', 100000)) / 100000
    const repeats = Math.max(1, num(part, 'repeatCount', 1000) / 1000)
    const span = (ms * repeats * (yes(part, 'autoRev') ? 2 : 1)) / speed
    longest = Math.max(longest, condition(part).delay + span)
  }
  const duration = num(clock, 'dur', longest || 500)
  const speed = Math.max(1, num(clock, 'spd', 100000)) / 100000
  return Math.max(0.001, Math.min(86400, duration / 1000 / speed))
}

function easing(clock: Element) {
  const allTimes = [clock, ...all(clock, 'cTn')]
  const accel = allTimes.some((c) => num(c, 'accel') > 0)
  const decel = allTimes.some((c) => num(c, 'decel') > 0)
  if (accel) return easingPreset(decel ? 'INOUT_CUBIC' : 'IN_CUBIC')
  return easingPreset(decel ? 'OUT_CUBIC' : 'LINEAR')
}

function trigger(clock: Element, gate?: Gate): LayerAnimation['trigger'] {
  const type = attr(clock, 'nodeType')
  if (type === 'clickEffect' || (gate?.click && gate.first)) return 'ON_CLICK'
  if (type === 'withEffect') return 'WITH_PREVIOUS'
  if (type === 'afterEffect' || gate?.first) return 'AFTER_PREVIOUS'
  return gate ? 'WITH_PREVIOUS' : 'ON_CLICK'
}

/** PowerPoint uses parallel clock trees inside each main-sequence click. A delay
 * can sit on any wrapper. Translate absolute offsets to the relative delay after
 * the preceding start or the longest-running member of a parallel group. */
export function readNativeEffects(ctx: SlideContext) {
  let index = 0,
    previous = 0,
    end = 0
  const ordered = effects(ctx.source.root)
  const targets = paragraphTargets(ctx, ordered)
  for (const { clock, offset, gate } of ordered) {
    const id = targets.get(clock) ?? ctx.shapes.get(attr(find(clock, 'spTgt'), 'spid'))
    if (!id) continue
    const node = ctx.graph.getNode(id)
    if (!node) continue
    const animation = defaultLayerAnimation(index++)
    animation.trigger = trigger(clock, gate)
    if (gate) gate.first = false
    if (animation.trigger === 'ON_CLICK') previous = end = 0
    animation.phase = attr(clock, 'presetClass') === 'exit' ? 'OUT' : 'IN'
    animation.style = styleOf(clock)
    animation.easing = easing(clock)
    animation.duration = duration(clock)
    const base = animation.trigger === 'WITH_PREVIOUS' ? previous : end
    const delay = Math.round(offset - base)
    if (delay > 0) animation.delay = delay / 1000
    previous = base + Math.max(0, delay)
    end = Math.max(end, previous + animation.duration * 1000)
    // Stage has one effect per editable layer. Preserve our exact extension if
    // present; still advance the native group clock for adjacent external effects.
    if (!node.animation) ctx.graph.updateNode(id, { animation })
  }
}
