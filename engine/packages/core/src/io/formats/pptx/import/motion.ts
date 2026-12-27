import * as v from 'valibot'

import type { SceneNode } from '@open-pencil/scene-graph'
import {
  defaultLayerAnimation,
  LAYER_ANIMATION_STYLES,
  defaultSlideTransition,
  SLIDE_TRANSITION_STYLES,
  type SlideTransition,
  type SlideTransitionStyle
} from '@open-pencil/scene-graph/slides'
import { easingSchema } from '@open-pencil/scene-graph/variables'

import {
  all,
  attr,
  child,
  children,
  EXTRA,
  find,
  num,
  type Element,
  type Parent
} from '#core/io/formats/pptx/opc'

import { readNativeEffects } from './clocks'
import type { SlideContext } from './context'

function effect(style: string): SlideTransitionStyle | undefined {
  return SLIDE_TRANSITION_STYLES.find((name) => name === style)
}

function nativeStyle(transition: Parent): SlideTransitionStyle {
  const visual = children(transition).find(
    (item) => !['extLst', 'sndAc'].includes(item.localName ?? '')
  )
  const kind = visual?.localName
  if (!kind || kind === 'cut') return 'NONE'
  if (kind === 'morph') return 'SMART_ANIMATE'
  const dir = attr(visual, 'dir', 'l')
  const side = new Map(Object.entries({ l: 'RIGHT', r: 'LEFT', d: 'TOP' })).get(dir) ?? 'BOTTOM'
  if (kind === 'push') return effect('PUSH_FROM_' + side) ?? 'DISSOLVE'
  if (kind === 'cover') return effect('MOVE_FROM_' + side) ?? 'DISSOLVE'
  if (kind === 'pull') {
    const target = new Map(Object.entries({ l: 'LEFT', r: 'RIGHT', d: 'BOTTOM' })).get(dir) ?? 'TOP'
    return effect('MOVE_OUT_TO_' + target) ?? 'DISSOLVE'
  }
  return 'DISSOLVE'
}

function nativeDuration(transition: Parent) {
  const speed = attr(transition, 'spd')
  const regular = speed === 'med' ? 750 : 500
  return Math.max(0, num(transition, 'p14:dur', speed === 'slow' ? 1000 : regular) / 1000)
}

function extraTransition(extra: Element, timing: SlideTransition['timing']) {
  const style = effect(attr(extra, 'style'))
  if (!style) return null
  const transition = defaultSlideTransition()
  transition.style = style
  transition.duration = Math.max(0, num(extra, 'duration', 0.3))
  transition.timing = timing
  transition.easing = readEasing(extra) ?? transition.easing
  return transition
}

function readEasing(extra: Element) {
  const saved = attr(extra, 'easing')
  if (!saved) return
  try {
    const parsed = v.safeParse(easingSchema, JSON.parse(saved))
    return parsed.success ? parsed.output : undefined
  } catch {
    return undefined
  }
}

export function slideProperties(slide: Element) {
  return slide.getElementsByTagNameNS(EXTRA, 'slide').item(0)
}

/** PowerPoint attaches an entrance to the arriving slide and a timer to the departing
 * one. A Slides transition stores both on the departing slide. */
export function transitions(ctx: SlideContext, previous?: SceneNode) {
  const root = ctx.source.root
  const native = find(root, 'transition')
  const extra = slideProperties(root)
  const delay = num(native, 'advTm', -1)
  const timing: SlideTransition['timing'] =
    delay < 0 ? { type: 'ON_CLICK' } : { type: 'AFTER_DELAY', delay: delay / 1000 }
  const own = extra ? extraTransition(extra, timing) : null
  const transition =
    own ?? (delay >= 0 ? { ...defaultSlideTransition(), style: 'NONE' as const, timing } : null)
  if (transition && ctx.slide.slide)
    ctx.graph.updateNode(ctx.slide.id, { slide: { ...ctx.slide.slide, transition } })
  if (!native || !previous?.slide || ctx.slide.slide?.skipped || extra) return
  const style = nativeStyle(native)
  if (style === 'NONE') return
  ctx.graph.updateNode(previous.id, {
    slide: {
      ...previous.slide,
      transition: {
        ...(previous.slide.transition ?? defaultSlideTransition()),
        style,
        duration: nativeDuration(native)
      }
    }
  })
}

export function mediaTimings(root: Element) {
  const map = new Map<string, Element>()
  for (const time of all(child(root, 'timing'), 'cMediaNode')) {
    const target = attr(find(time, 'spTgt'), 'spid')
    if (target) map.set(target, time)
  }
  return map
}

function savedAnimations(ctx: SlideContext) {
  for (const build of children(slideProperties(ctx.source.root), 'build')) {
    const id = ctx.shapes.get(attr(build, 'id'))
    const style = LAYER_ANIMATION_STYLES.find((style) => style === attr(build, 'style'))
    if (!id || !style) continue
    const animation = defaultLayerAnimation(Math.max(0, num(build, 'order')))
    animation.style = style
    animation.duration = Math.max(0.001, num(build, 'duration', 0.5))
    animation.phase = attr(build, 'phase') === 'OUT' ? 'OUT' : 'IN'
    const trigger = attr(build, 'trigger')
    animation.trigger =
      trigger === 'WITH_PREVIOUS' || trigger === 'AFTER_PREVIOUS' ? trigger : 'ON_CLICK'
    const delay = num(build, 'delay')
    if (delay > 0) animation.delay = delay
    animation.easing = readEasing(build) ?? animation.easing
    ctx.graph.updateNode(id, { animation })
  }
}

export function animations(ctx: SlideContext) {
  for (const item of children(slideProperties(ctx.source.root), 'matched')) {
    const id = ctx.shapes.get(attr(item, 'id'))
    if (id && ctx.graph.getNode(id)?.name.startsWith('!!'))
      ctx.graph.updateNode(id, { name: attr(item, 'name') })
  }
  savedAnimations(ctx)
  readNativeEffects(ctx)
}
