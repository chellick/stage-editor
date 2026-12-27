import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import {
  resolveSlideTransition,
  timedBuild,
  LAYER_SLIDE_DISTANCE,
  layerAnimationDirection,
  type LayerAnimation,
  type ResolvedSlideTransition,
  type SlideMedia
} from '@open-pencil/scene-graph/slides'
import { resolveMotion } from '@open-pencil/scene-graph/variables'

import { add, child, EXTENSION_ID, P14, type Element } from './opc'

export interface Entry {
  id: string
  node: SceneNode
  clip?: SlideMedia
  shape?: Element
  nv?: Element
}
const GO = new Map(Object.entries({ LEFT: 'l', RIGHT: 'r', TOP: 'u', BOTTOM: 'd' }))
const FROM = new Map(Object.entries({ LEFT: 'r', RIGHT: 'l', TOP: 'd', BOTTOM: 'u' }))

function nativeTransition(
  parent: Element,
  arrival: ResolvedSlideTransition | null,
  delay: number | null,
  modern: boolean
) {
  const duration = arrival?.duration ?? 0
  const transition = add(parent, 'p:transition')
  const normal = duration < 0.85 ? 'med' : 'slow'
  transition.setAttribute('spd', duration < 0.55 ? 'fast' : normal)
  if (delay !== null) transition.setAttribute('advTm', String(Math.round(delay * 1000)))
  if (!arrival || arrival.style === 'NONE') return
  if (modern) transition.setAttributeNS(P14, 'p14:dur', String(Math.round(duration * 1000)))
  const style = arrival.style
  const edge = style.split('_').at(-1) ?? 'LEFT'
  const dir = FROM.get(edge) ?? 'l'
  if (style === 'SMART_ANIMATE' && modern) add(transition, 'p159:morph', { option: 'byObject' })
  else if (style.startsWith('PUSH_') || style.startsWith('SLIDE_FROM_'))
    add(transition, 'p:push', { dir })
  else if (style.startsWith('MOVE_FROM_')) add(transition, 'p:cover', { dir })
  else if (style.includes('_OUT_TO_')) add(transition, 'p:pull', { dir: GO.get(edge) ?? 'r' })
  else add(transition, 'p:fade')
}

function transitionXML(
  root: Element,
  arrival: ResolvedSlideTransition | null,
  delay: number | null
) {
  if (!arrival || arrival.style === 'NONE') {
    if (delay !== null) nativeTransition(root, null, delay, false)
    return
  }
  const alternate = add(root, 'mc:AlternateContent')
  const morph = arrival.style === 'SMART_ANIMATE'
  const pick = add(alternate, 'mc:Choice', { Requires: morph ? 'p159' : 'p14' })
  pick.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns:p14', P14)
  if (morph)
    pick.setAttributeNS(
      'http://www.w3.org/2000/xmlns/',
      'xmlns:p159',
      'http://schemas.microsoft.com/office/powerpoint/2015/09/main'
    )
  nativeTransition(pick, arrival, delay, true)
  nativeTransition(add(alternate, 'mc:Fallback'), arrival, delay, false)
}

function start(parent: Element, delay: number | 'indefinite') {
  add(add(parent, 'p:stCondLst'), 'p:cond', { delay })
}
function target(parent: Element, id: string) {
  add(add(parent, 'p:tgtEl'), 'p:spTgt', { spid: id })
}
function clipTiming(parent: Element, shape: string, media: SlideMedia, id: number) {
  const node = add(add(parent, media.kind === 'video' ? 'p:video' : 'p:audio'), 'p:cMediaNode', {
    mute: Number(media.muted),
    vol: Math.round(media.volume * 100000),
    showWhenStopped: 1
  })
  const time = add(node, 'p:cTn', { id, fill: 'hold', display: 0 })
  if (media.loop) time.setAttribute('repeatCount', 'indefinite')
  if (media.rate !== 1) time.setAttribute('spd', String(Math.round(media.rate * 100000)))
  start(time, media.autoplay ? 0 : 'indefinite')
  target(node, shape)
}

interface Effect {
  id: string
  animation: LayerAnimation
  start: number
  seconds: number
}

// PowerPoint has two linear acceleration ramps. Keep the exact cubic or spring
// in the Stage extension, and derive native ramps for other viewers.
function acceleration({ easing, bezier }: LayerAnimation['easing']): Record<string, number> {
  if (easing === 'LINEAR') return {}
  if (easing === 'EASE_IN' || easing === 'IN_CUBIC') return { accel: 90000 }
  if (easing === 'OUT_CUBIC') return { decel: 90000 }
  if (easing === 'INOUT_CUBIC') return { accel: 50000, decel: 50000 }
  if (easing === 'CUSTOM_CUBIC' && bezier) {
    const ratio = Math.max(0, Math.min(1, bezier.x1 / (bezier.x1 + 1 - bezier.x2 || 1)))
    const accel = Math.round(95000 * ratio)
    return { accel, decel: 95000 - accel }
  }
  return { decel: 80000 }
}

function animationTiming(
  group: Element,
  { id: shape, animation, start: delay, seconds }: Effect,
  id: number,
  slide: SceneNode
) {
  const click = animation.trigger === 'ON_CLICK'
  const entry = animation.phase === 'IN'
  const direction = layerAnimationDirection(animation.style)
  const scale = animation.style === 'SPIN' || animation.style === 'ZOOM'
  const native = direction ? 2 : 10
  const linked = animation.trigger === 'WITH_PREVIOUS' ? 'withEffect' : 'afterEffect'
  const step = add(add(group, 'p:par'), 'p:cTn', {
    id,
    fill: 'hold',
    presetID: scale ? 23 : native,
    presetClass: entry ? 'entr' : 'exit',
    presetSubtype: direction ? { DOWN: 1, LEFT: 2, UP: 4, RIGHT: 8 }[direction] : 0,
    nodeType: click ? 'clickEffect' : linked
  })
  start(step, Math.round(delay * 1000))
  const ramps = acceleration(animation.easing)
  const children = add(step, 'p:childTnLst')
  if (entry) {
    const set = add(children, 'p:set')
    const behavior = add(set, 'p:cBhvr')
    start(add(behavior, 'p:cTn', { id: id + 1, dur: 1, fill: 'hold' }), 0)
    target(behavior, shape)
    add(add(behavior, 'p:attrNameLst'), 'p:attrName').textContent = 'style.visibility'
    add(add(set, 'p:to'), 'p:strVal', { val: 'visible' })
  }
  const effect = add(children, 'p:animEffect', { transition: entry ? 'in' : 'out', filter: 'fade' })
  const behavior = add(effect, 'p:cBhvr')
  const dur = Math.max(1, Math.round(seconds * 1000))
  add(behavior, 'p:cTn', { id: id + 2, dur, ...ramps })
  target(behavior, shape)
  function motion(element: Element, nodeId: number) {
    const control = add(element, 'p:cBhvr')
    add(control, 'p:cTn', { id: nodeId, dur, fill: 'hold', ...ramps })
    target(control, shape)
  }
  if (scale) {
    const zoom = add(children, 'p:animScale')
    motion(zoom, id + 3)
    const minimum = animation.style === 'SPIN' ? 62000 : 12000
    const from = entry ? minimum : 100000,
      to = entry ? 100000 : minimum
    add(zoom, 'p:from', { x: from, y: from })
    add(zoom, 'p:to', { x: to, y: to })
    if (animation.style === 'SPIN')
      motion(
        add(children, 'p:animRot', { from: entry ? -5400000 : 0, to: entry ? 0 : 5400000 }),
        id + 4
      )
  } else if (direction) {
    const offset = LAYER_SLIDE_DISTANCE * (entry ? -1 : 1)
    const x =
      ({ RIGHT: 1, LEFT: -1, DOWN: 0, UP: 0 }[direction] * offset) / Math.max(1, slide.width)
    const y =
      ({ RIGHT: 0, LEFT: 0, DOWN: 1, UP: -1 }[direction] * offset) / Math.max(1, slide.height)
    const point = x + ' ' + y
    const path = entry ? 'M ' + point + ' L 0 0 E' : 'M 0 0 L ' + point + ' E'
    motion(
      add(children, 'p:animMotion', { origin: 'layout', path, pathEditMode: 'relative' }),
      id + 3
    )
  }
}

/** A media timeline is independent of the main sequence of presenter clicks. */
function timing(root: Element, graph: SceneGraph, entries: Entry[], slide: SceneNode) {
  const clips = entries.filter((item) => item.clip)
  const shapes = new Map(entries.map(({ id, node }) => [node.id, id]))
  const steps = timedBuild(graph, slide.id).map((step) => ({
    onClick: step.onClick,
    effects: step.layers.flatMap((layer) => {
      const id = shapes.get(layer.id)
      if (!id) return []
      const value = layer.step.animation
      return [
        {
          id,
          start: layer.start,
          seconds: layer.seconds,
          animation: { ...value, ...resolveMotion(graph, value, layer.id) }
        }
      ]
    })
  }))
  const animations = steps.flatMap((step) => step.effects)
  if (!clips.length && !animations.length) return animations
  const time = add(root, 'p:timing')
  const master = add(add(add(time, 'p:tnLst'), 'p:par'), 'p:cTn', {
    id: 1,
    dur: 'indefinite',
    restart: 'never',
    nodeType: 'tmRoot'
  })
  const nodes = add(master, 'p:childTnLst')
  let id = 3
  if (animations.length) {
    const sequence = add(nodes, 'p:seq', { concurrent: 1, nextAc: 'seek' })
    const main = add(sequence, 'p:cTn', { id: 2, dur: 'indefinite', nodeType: 'mainSeq' })
    const list = add(main, 'p:childTnLst')
    for (const step of steps) {
      if (!step.effects.length) continue
      const group = add(add(list, 'p:par'), 'p:cTn', { id: id++, fill: 'hold' })
      start(group, step.onClick ? 'indefinite' : 0)
      // A main-sequence step wraps an independent clock containing its preset
      // effects. Without this level Impress promotes an automatic step to a click.
      const clock = add(add(add(group, 'p:childTnLst'), 'p:par'), 'p:cTn', {
        id: id++,
        fill: 'hold'
      })
      start(clock, 0)
      const effects = add(clock, 'p:childTnLst')
      for (const [index, entry] of step.effects.entries()) {
        const firstClick = index === 0 && step.onClick && entry.animation.trigger !== 'ON_CLICK'
        animationTiming(
          effects,
          firstClick ? { ...entry, animation: { ...entry.animation, trigger: 'ON_CLICK' } } : entry,
          id,
          slide
        )
        id += 5
      }
    }
    for (const [key, evt] of [
      ['p:prevCondLst', 'onPrev'],
      ['p:nextCondLst', 'onNext']
    ]) {
      const condition = add(add(sequence, key), 'p:cond', { evt, delay: 0 })
      add(add(condition, 'p:tgtEl'), 'p:sldTgt')
    }
    const builds = add(time, 'p:bldLst')
    for (const entry of animations) add(builds, 'p:bldP', { spid: entry.id, grpId: 0 })
  }
  for (const entry of clips) if (entry.clip) clipTiming(nodes, entry.id, entry.clip, id++)
  return animations
}

export function timeline(
  root: Element,
  graph: SceneGraph,
  slide: SceneNode,
  previous: SceneNode | undefined,
  entries: Entry[],
  width: number
) {
  const arrival = previous && !slide.slide?.skipped ? resolveSlideTransition(graph, previous) : null
  const outgoing = resolveSlideTransition(graph, slide)
  transitionXML(root, arrival, outgoing?.delay ?? null)
  const animations = timing(root, graph, entries, slide)
  if (slide.type !== 'SLIDE' && !animations.length) return
  const list = child(root, 'extLst') ?? add(root, 'p:extLst')
  const properties = add(add(list, 'p:ext', { uri: EXTENSION_ID }), 'sx:slide', { width })
  properties.setAttribute('sourceWidth', String(slide.width))
  properties.setAttribute('sourceHeight', String(slide.height))
  const paint = entries.find(
    (entry) => entry.node.id === slide.id && entry.shape?.localName === 'sp'
  )
  if (paint) properties.setAttribute('backgroundShape', paint.id)
  if (outgoing) {
    properties.setAttribute('style', outgoing.style)
    properties.setAttribute('duration', String(outgoing.duration))
    properties.setAttribute('easing', JSON.stringify(outgoing.easing))
  }
  for (const { id, animation } of animations)
    add(properties, 'sx:build', {
      id,
      style: animation.style,
      order: animation.order,
      phase: animation.phase,
      trigger: animation.trigger,
      ...(animation.delay && { delay: animation.delay }),
      duration: animation.duration,
      easing: JSON.stringify(animation.easing)
    })
}
