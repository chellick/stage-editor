import { clamp } from 'es-toolkit/math'

import type { Effect, Fill, SceneNode, Stroke } from '@open-pencil/scene-graph'
import { mixColor } from '@open-pencil/scene-graph/motion'
import type { Matrix } from '@open-pencil/scene-graph/primitives'

export const mix = (from: number, to: number, t: number) => from + (to - from) * t

export function turn(from: number, to: number, t: number) {
  const distance = (to - from) % 360
  const shortest = Math.abs(distance) > 180 ? distance - Math.sign(distance) * 360 : distance
  return from + shortest * t
}

function matrix(a: Matrix, b: Matrix, t: number): Matrix {
  return {
    m00: mix(a.m00, b.m00, t),
    m01: mix(a.m01, b.m01, t),
    m02: mix(a.m02, b.m02, t),
    m10: mix(a.m10, b.m10, t),
    m11: mix(a.m11, b.m11, t),
    m12: mix(a.m12, b.m12, t)
  }
}

function samePaint(a: Fill, b: Fill) {
  return (
    a.type === b.type &&
    a.imageHash === b.imageHash &&
    a.videoHash === b.videoHash &&
    a.imageScaleMode === b.imageScaleMode &&
    a.gradientStops?.length === b.gradientStops?.length
  )
}

function mixPaint<T extends Fill>(a: T, b: T, t: number): T {
  const paint = {
    ...b,
    visible: a.visible || b.visible,
    opacity: mix(a.visible ? a.opacity : 0, b.visible ? b.opacity : 0, t),
    color: mixColor(a.color, b.color, t)
  }
  if (a.gradientTransform && b.gradientTransform)
    paint.gradientTransform = matrix(a.gradientTransform, b.gradientTransform, t)
  if (a.imageTransform && b.imageTransform)
    paint.imageTransform = matrix(a.imageTransform, b.imageTransform, t)
  const previous = a.gradientStops
  if (previous && b.gradientStops) {
    paint.gradientStops = b.gradientStops.map((stop, i) => ({
      color: mixColor(previous[i].color, stop.color, t),
      position: mix(previous[i].position, stop.position, t)
    }))
  }
  return paint
}

function paints<T extends Fill>(
  before: T[],
  after: T[],
  t: number,
  blend: (a: T, b: T, t: number) => T
): T[] {
  const result: T[] = []
  for (let i = 0; i < Math.max(before.length, after.length); i++) {
    const a = before.at(i)
    const b = after.at(i)
    if (a && b && samePaint(a, b)) {
      result.push(blend(a, b, t))
      continue
    }
    // Images that differ crossfade inside the same moving outline. Account for the
    // overlying opacity so an opaque pair never reveals the background halfway.
    const top = b?.visible ? b.opacity * t : 0
    if (a && t < 1) result.push({ ...a, opacity: (a.opacity * (1 - t)) / (1 - top) })
    if (b && t > 0) result.push({ ...b, opacity: top })
  }
  return result
}

function stroke(a: Stroke, b: Stroke, t: number): Stroke {
  return { ...mixPaint(a, b, t), weight: mix(a.weight, b.weight, t) }
}

function dimEffect(effect: Effect, t: number): Effect {
  const shadow = effect.type === 'DROP_SHADOW' || effect.type === 'INNER_SHADOW'
  return {
    ...effect,
    radius: shadow ? effect.radius : effect.radius * t,
    color: { ...effect.color, a: effect.color.a * t }
  }
}

function effects(before: Effect[], after: Effect[], t: number) {
  const result: Effect[] = []
  for (let i = 0; i < Math.max(before.length, after.length); i++) {
    const a = before.at(i)
    const b = after.at(i)
    if (a?.visible && b?.visible && a.type === b.type) {
      result.push({
        ...b,
        radius: mix(a.radius, b.radius, t),
        spread: mix(a.spread, b.spread, t),
        offset: { x: mix(a.offset.x, b.offset.x, t), y: mix(a.offset.y, b.offset.y, t) },
        color: mixColor(a.color, b.color, t)
      })
    } else {
      if (a?.visible && t < 1) result.push(dimEffect(a, 1 - t))
      if (b?.visible && t > 0) result.push(dimEffect(b, t))
    }
  }
  return result
}

/** Keep alpha, stops, radii and filter strength in their valid ranges on spring overshoot. */
export function transitionAppearance(
  a: SceneNode,
  b: SceneNode,
  progress: number
): Partial<SceneNode> {
  const t = clamp(progress, 0, 1)
  const fields: Partial<SceneNode> = {
    opacity: mix(a.opacity, b.opacity, t),
    fills: paints(a.fills, b.fills, t, mixPaint),
    strokes: paints(a.strokes, b.strokes, t, stroke),
    strokeWeight: mix(a.strokeWeight, b.strokeWeight, t),
    effects: effects(a.effects, b.effects, t),
    cornerRadius: mix(a.cornerRadius, b.cornerRadius, t),
    cornerSmoothing: mix(a.cornerSmoothing, b.cornerSmoothing, t)
  }
  if (a.independentCorners || b.independentCorners) {
    fields.independentCorners = true
    for (const key of [
      'topLeftRadius',
      'topRightRadius',
      'bottomLeftRadius',
      'bottomRightRadius'
    ] as const) {
      fields[key] = mix(
        a.independentCorners ? a[key] : a.cornerRadius,
        b.independentCorners ? b[key] : b.cornerRadius,
        t
      )
    }
  }
  if (a.arcData && b.arcData) {
    fields.arcData = {
      startingAngle: mix(a.arcData.startingAngle, b.arcData.startingAngle, t),
      endingAngle: mix(a.arcData.endingAngle, b.arcData.endingAngle, t),
      innerRadius: mix(a.arcData.innerRadius, b.arcData.innerRadius, t)
    }
  }
  return fields
}
