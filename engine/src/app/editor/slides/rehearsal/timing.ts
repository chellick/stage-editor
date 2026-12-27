import * as v from 'valibot'

import type { Editor } from '@open-pencil/core'
import { extractPageContext } from '@open-pencil/core/io'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import {
  animatedLayers,
  defaultSlideTransition,
  presentedSlides,
  resolveSlideTransition,
  slideSettings,
  timedBuild,
  type SlideTransition
} from '@open-pencil/scene-graph/slides'
import { easingSeconds } from '@open-pencil/scene-graph/variables'

import { readField, withField } from '@/app/editor/slides/metadata'

const key = 'rehearsal-v1'
const secondsSchema = v.pipe(v.number(), v.finite(), v.minValue(0))
const layerMarkSchema = v.object({ generated: secondsSchema, original: v.optional(secondsSchema) })
const slideMarkSchema = v.object({
  generated: secondsSchema,
  empty: v.boolean(),
  original: v.union([
    v.object({ type: v.literal('ON_CLICK') }),
    v.object({
      type: v.literal('AFTER_DELAY'),
      delay: secondsSchema,
      delayVariableId: v.optional(v.string())
    })
  ])
})
function round(time: number) {
  return Math.round(Math.max(0, time) * 1000) / 1000
}

export function transitionSeconds(graph: SceneGraph, id: string) {
  const slide = graph.getNode(id)
  const resolved = slide && resolveSlideTransition(graph, slide)
  return resolved && resolved.style !== 'NONE'
    ? easingSeconds(resolved.easing, resolved.duration)
    : 0
}

/** Restore only fields that still hold our last generated values. Changes made to
 * a layer's effect, duration or slide transition after rehearsal are retained. */
function restore(graph: SceneGraph, id: string) {
  const node = graph.getNode(id)
  if (!node) return false
  let changed = false
  const settings = slideSettings(node)
  const mark = readField(node, key, slideMarkSchema)
  if (settings && mark) {
    const { transition } = settings
    const unchanged =
      transition?.timing.type === 'AFTER_DELAY' &&
      Math.abs(transition.timing.delay - mark.generated) < 0.001 &&
      !transition.timing.delayVariableId
    const original = unchanged
      ? (mark.empty && transition.style === 'NONE'
        ? null
        : { ...transition, timing: mark.original })
      : transition
    graph.updateNode(id, {
      slide: { ...settings, transition: original },
      pluginData: withField(node, key, null)
    })
    changed = true
  }
  for (const layer of animatedLayers(graph, id)) {
    const current = graph.getNode(layer.id)
    const original = current && readField(current, key, layerMarkSchema)
    if (!current || !original) continue
    const animation = { ...layer.animation }
    if (
      animation.trigger === 'AFTER_PREVIOUS' &&
      Math.abs((animation.delay ?? 0) - original.generated) < 0.001
    ) {
      animation.trigger = 'ON_CLICK'
      if (original.original !== undefined) animation.delay = original.original
      else delete animation.delay
    }
    graph.updateNode(layer.id, { animation, pluginData: withField(current, key, null) })
    changed = true
  }
  return changed
}

/** Rehearsals use ordinary click groups, even if a previous take made them automatic. */
export function manualPlayback(graph: SceneGraph, page: string) {
  const ids = presentedSlides(graph, page)
  const copy = extractPageContext(graph, page, ids, { shareTables: true })
  let saved = false
  for (const id of ids) {
    if (restore(copy, id)) saved = true
    const slide = copy.getNode(id)
    const settings = slide && slideSettings(slide)
    const transition = settings?.transition
    if (settings && transition?.timing.type === 'AFTER_DELAY')
      copy.updateNode(id, {
        slide: { ...settings, transition: { ...transition, timing: { type: 'ON_CLICK' } } }
      })
  }
  return { graph: copy, ids, saved }
}

export interface Take {
  id: string
  slide: number
  name: string
  seconds: number
  minimum: number
  complete: boolean
  waits: Map<string, number>
  include: boolean
}
/** A click may interrupt an animation. Preserve every effect at its original
 * speed, and lengthen the recorded slide enough for the final effect to finish. */
export function reviewSlide(
  graph: SceneGraph,
  id: string,
  index: number,
  clicks: readonly number[],
  elapsed: number
): Take {
  let end = 0
  const waits = new Map<string, number>()
  const steps = timedBuild(graph, id)
  let complete = true
  for (const [i, step] of steps.entries()) {
    const first = step.layers[0]
    const time = step.onClick ? clicks[i] : 0
    if (!Number.isFinite(time)) {
      complete = false
      break
    }
    const gap = round(time - end)
    if (step.onClick && first) waits.set(first.id, round(gap + (first.step.animation.delay ?? 0)))
    end += gap + step.seconds
  }
  const minimum = round(Math.max(0.1, end))
  const seconds = Math.max(minimum, round(elapsed))
  return {
    id,
    slide: index + 1,
    name: graph.getNode(id)?.name ?? '',
    seconds,
    minimum,
    complete,
    waits,
    include: complete
  }
}

function scheduleSlide(graph: SceneGraph, node: SceneNode, take: Take) {
  const settings = slideSettings(node)
  if (!settings) return
  const base = settings.transition ?? {
    ...defaultSlideTransition(),
    style: 'NONE' as const,
    duration: 0
  }
  const generated = round(Math.max(take.minimum, take.seconds))
  const transition: SlideTransition = { ...base, timing: { type: 'AFTER_DELAY', delay: generated } }
  graph.updateNode(node.id, {
    slide: { ...settings, transition },
    pluginData: withField(node, key, {
      generated,
      original: base.timing,
      empty: !settings.transition
    })
  })
  for (const [id, delay] of take.waits) {
    const layer = graph.getNode(id)
    const animation = layer?.animation
    if (!layer || animation?.trigger !== 'ON_CLICK') continue
    graph.updateNode(id, {
      animation: { ...animation, trigger: 'AFTER_PREVIOUS', delay },
      pluginData: withField(layer, key, { generated: delay, original: animation.delay })
    })
  }
}

/** Clears the rehearsal or commits checked takes as regular, editable timings.
 * Hidden slides are never part of a rehearsal. */
export function saveTimings(editor: Editor, label: string, takes: readonly Take[] | null) {
  const { graph, state } = editor
  const available = new Set(presentedSlides(graph, state.currentPageId))
  editor.recordEdit({ label, ownStep: true, selection: 'keep' }, () => {
    if (!takes) {
      for (const id of available) restore(graph, id)
      return
    }
    for (const take of takes) {
      if (
        !take.include ||
        !take.complete ||
        !available.has(take.id) ||
        !Number.isFinite(take.seconds)
      )
        continue
      restore(graph, take.id)
      const node = graph.getNode(take.id)
      if (node) scheduleSlide(graph, node, take)
    }
  })
  editor.requestRender()
}
