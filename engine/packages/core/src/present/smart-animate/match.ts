import { isEqual } from 'es-toolkit/predicate'

import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { sameShapeTopology } from '@open-pencil/scene-graph/motion'
import type { LayerFrame } from '@open-pencil/scene-graph/slides'

/** One shared layer. A changed label or incompatible path travels as two fading faces. */
export interface Match {
  from: SceneNode
  to: SceneNode
  crossfade: boolean
  still: boolean
  samePaint: boolean
  sameShape: boolean
  children?: string[]
}

export interface SmartPlan {
  root: string
  matches: Match[]
  outgoing: string[]
  incoming: string[]
}

// Most slide duplicates keep their background, chrome and many layers
// unchanged. Classify them once, so they can use normal cached rendering.
function staticBox(a: SceneNode, b: SceneNode) {
  return (
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.height === b.height &&
    a.rotation === b.rotation &&
    a.skew === b.skew
  )
}

function staticAppearance(a: SceneNode, b: SceneNode) {
  return (
    a.opacity === b.opacity &&
    a.cornerRadius === b.cornerRadius &&
    a.cornerSmoothing === b.cornerSmoothing &&
    a.strokeWeight === b.strokeWeight &&
    !a.independentCorners &&
    !b.independentCorners &&
    isEqual(a.arcData, b.arcData) &&
    isEqual(a.fills, b.fills) &&
    isEqual(a.strokes, b.strokes) &&
    isEqual(a.effects, b.effects)
  )
}

function changesArtwork(from: SceneNode, to: SceneNode): boolean {
  if (from.flipX !== to.flipX || from.flipY !== to.flipY) return true
  if (from.type === 'TEXT') {
    return (
      from.text !== to.text ||
      from.fontFamily !== to.fontFamily ||
      from.fontWeight !== to.fontWeight ||
      from.italic !== to.italic ||
      from.fontSize !== to.fontSize ||
      from.textAlignHorizontal !== to.textAlignHorizontal ||
      from.textAlignVertical !== to.textAlignVertical ||
      !isEqual(from.lineHeight, to.lineHeight) ||
      !isEqual(from.letterSpacing, to.letterSpacing) ||
      !isEqual(from.styleRuns, to.styleRuns)
    )
  }
  if (from.type === 'VECTOR') {
    return (
      !from.vectorNetwork ||
      !to.vectorNetwork ||
      !sameShapeTopology(from.vectorNetwork, to.vectorNetwork)
    )
  }
  return from.type === 'BOOLEAN_OPERATION'
}

function visibleLayers(
  graph: SceneGraph,
  parent: SceneNode,
  layers: ReadonlyMap<string, LayerFrame>
) {
  return graph
    .getChildren(parent.id)
    .filter((node) => node.visible && !node.internalOnly && layers.get(node.id)?.opacity !== 0)
}

// Instance children use their copied layer names. Restrict a match to siblings with
// corresponding parents, so two separate cards can each contain a layer named “Title”.
function key(node: SceneNode): string {
  return node.type + (node.isMask ? '/mask/' : '/layer/') + node.name
}

/** Pair repeated names once each, in stacking order, without quadratic sibling scans. */
function matchSiblings(before: SceneNode[], after: SceneNode[]) {
  const available = new Map<string, SceneNode[]>()
  for (const layer of after.toReversed()) {
    const name = key(layer)
    const group = available.get(name)
    if (group) group.push(layer)
    else available.set(name, [layer])
  }
  const matches = new Map<string, { before: SceneNode; preceding: string[] }>()
  let preceding: string[] = []
  for (const layer of before) {
    const next = available.get(key(layer))?.pop()
    if (!next) preceding.push(layer.id)
    else {
      matches.set(next.id, { before: layer, preceding })
      preceding = []
    }
  }
  return { matches, trailing: preceding }
}

/**
 * Each parent uses the destination's order. Insert departing artwork immediately below
 * its next surviving sibling. Only these temporary child lists change during the show.
 */
export function planSmartAnimate(
  graph: SceneGraph,
  before: string,
  after: string,
  layers: ReadonlyMap<string, LayerFrame>
): SmartPlan | null {
  const source = graph.getNode(before)
  const target = graph.getNode(after)
  if (!source || !target || source.width !== target.width || source.height !== target.height) {
    return null
  }
  const plan: SmartPlan = { root: target.id, matches: [], outgoing: [], incoming: [] }
  function pair(from: SceneNode, to: SceneNode, crossfade = false) {
    const samePaint = !crossfade && staticAppearance(from, to)
    const sameShape = to.type !== 'VECTOR' || isEqual(from.vectorNetwork, to.vectorNetwork)
    const still = samePaint && sameShape && staticBox(from, to)
    const match: Match = { from, to, crossfade, still, samePaint, sameShape }
    plan.matches.push(match)
    if (crossfade || (!from.childIds.length && !to.childIds.length)) return
    const old = visibleLayers(graph, from, layers)
    const next = visibleLayers(graph, to, layers)
    const { matches, trailing } = matchSiblings(old, next)
    const children: string[] = []
    function departing(ids: string[]) {
      for (const id of ids) {
        children.push(id)
        plan.outgoing.push(id)
      }
    }
    for (const layer of next) {
      const previous = matches.get(layer.id)
      if (previous) {
        departing(previous.preceding)
        const separate = changesArtwork(previous.before, layer)
        if (separate) children.push(previous.before.id)
        pair(previous.before, layer, separate)
      } else {
        plan.incoming.push(layer.id)
      }
      children.push(layer.id)
    }
    departing(trailing)
    if (to.id === plan.root || !isEqual(children, to.childIds)) {
      match.children = children
      match.still = false
    }
  }
  pair(source, target)
  return plan
}
