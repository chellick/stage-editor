import { clamp } from 'es-toolkit/math'

import type { SceneNode } from '@open-pencil/scene-graph'
import {
  mixShapes,
  type AnimatedLayer,
  type MotionTransform
} from '@open-pencil/scene-graph/motion'
import type { LayerFrame } from '@open-pencil/scene-graph/slides'

import type { Match, SmartPlan } from './match'
import { mix, transitionAppearance, turn } from './paint'

export { planSmartAnimate, type SmartPlan } from './match'

const REST: MotionTransform = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 }

function mixTransform(a: MotionTransform, b: MotionTransform, t: number): MotionTransform {
  return {
    x: mix(a.x, b.x, t),
    y: mix(a.y, b.y, t),
    scaleX: mix(a.scaleX, b.scaleX, t),
    scaleY: mix(a.scaleY, b.scaleY, t),
    rotation: turn(a.rotation, b.rotation, t)
  }
}

function fade(layers: Map<string, LayerFrame>, id: string, amount: number) {
  const prior = layers.get(id)
  layers.set(id, {
    x: prior?.x ?? 0,
    y: prior?.y ?? 0,
    opacity: amount * (prior?.opacity ?? 1)
  })
}

/** Place pre-shaped text and incompatible paths as complete artwork. This keeps text
 * line breaks and glyph positions stable while the label travels and scales. */
function placeArtwork(
  node: SceneNode,
  layer: AnimatedLayer | undefined,
  rect: ReturnType<typeof movingBox>,
  transform: MotionTransform
): AnimatedLayer {
  const { width, height } = node
  return {
    ...layer,
    fields: {
      ...layer?.fields,
      x: rect.x + (rect.width - width) / 2,
      y: rect.y + (rect.height - height) / 2,
      rotation: 0,
      skew: rect.skew
    },
    transform: {
      ...transform,
      rotation: rect.rotation + transform.rotation,
      scaleX: transform.scaleX * (width > 0 ? rect.width / width : 1),
      scaleY: transform.scaleY * (height > 0 ? rect.height / height : 1)
    }
  }
}

function movingBox(from: SceneNode, to: SceneNode, t: number) {
  return {
    x: mix(from.x, to.x, t),
    y: mix(from.y, to.y, t),
    width: Math.max(0, mix(from.width, to.width, t)),
    height: Math.max(0, mix(from.height, to.height, t)),
    rotation: turn(from.rotation, to.rotation, t),
    skew: mix(from.skew, to.skew, t)
  }
}

function shapeAt(from: SceneNode, to: SceneNode, position: number, fields: Partial<SceneNode>) {
  if (to.type !== 'VECTOR' || !from.vectorNetwork || !to.vectorNetwork) return
  const path = mixShapes(from.vectorNetwork, to.vectorNetwork, position)
  if (path) Object.assign(fields, { vectorNetwork: path, fillGeometry: [], strokeGeometry: [] })
}

function drawMatch(
  pair: Match,
  position: number,
  root: string,
  layers: Map<string, LayerFrame>,
  motion: Map<string, AnimatedLayer>
) {
  const previous = motion.get(pair.from.id)
  const next = motion.get(pair.to.id)
  const dynamic = !!(previous || next)
  if (pair.still && !dynamic) return
  const from = previous ? { ...pair.from, ...previous.fields } : pair.from
  const to = next ? { ...pair.to, ...next.fields } : pair.to
  const transform = mixTransform(previous?.transform ?? REST, next?.transform ?? REST, position)
  // The destination slide's own offset in the grid is taken back by drawPresentation.
  // Its children already share a local coordinate system with the departing slide.
  const rect = movingBox(to.id === root ? to : from, to, position)
  if (pair.crossfade) {
    const t = clamp(position, 0, 1)
    fade(layers, from.id, 1 - t)
    fade(layers, to.id, t)
    motion.set(from.id, placeArtwork(from, previous, rect, transform))
    motion.set(to.id, placeArtwork(to, next, rect, transform))
    return
  }
  const appearance = pair.samePaint && !dynamic ? {} : transitionAppearance(from, to, position)
  if (to.type === 'TEXT') {
    const artwork = placeArtwork(to, next, rect, transform)
    Object.assign(artwork.fields, appearance)
    motion.set(to.id, artwork)
    return
  }
  const fields: Partial<SceneNode> = { ...next?.fields, ...rect, ...appearance }
  if (pair.children) fields.childIds = pair.children
  if (!pair.sameShape || dynamic) shapeAt(from, to, position, fields)
  motion.set(to.id, { ...next, fields, transform })
}

/** Compose a single transient tree on the destination slide. No changes are written to
 * either document layer, so jumping mid-transition never leaves a half-moved object. */
export function animateMatches(
  plan: SmartPlan,
  position: number,
  layers: Map<string, LayerFrame>,
  motion: Map<string, AnimatedLayer>
) {
  const t = clamp(position, 0, 1)
  for (const id of plan.incoming) fade(layers, id, t)
  for (const id of plan.outgoing) fade(layers, id, 1 - t)
  for (const pair of plan.matches) drawMatch(pair, position, plan.root, layers, motion)
}
