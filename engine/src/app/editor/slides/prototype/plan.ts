import * as v from 'valibot'

import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { clipsChildren } from '@open-pencil/scene-graph/node-defaults'
import {
  PROTOTYPE_LIMITS,
  overlayPositionSchema,
  type PrototypeAction,
  type PrototypeFrame
} from '@open-pencil/scene-graph/slides'

import { linkedActions, screenOptions } from '@/app/editor/design/flow'

import { box, clipPolygon, polygon, toLocal } from './geometry'
import { reactions, startingFlow, startingFrame, type Reaction } from './reactions'

export class PrototypeLimitError extends Error {
  override name = 'PrototypeLimitError'
}

export interface Screen {
  node: SceneNode
  page: string
  flow: string | undefined
  first: boolean
}

export interface PrototypeSource {
  graph: SceneGraph
  choices: Screen[]
  byId: Map<string, SceneNode>
  screens: Set<string>
}

export interface PlannedFrame {
  node: SceneNode
  details: Omit<PrototypeFrame, 'poster' | 'image'>
}

function checkSize(width: number, height: number) {
  if (
    !Number.isFinite(width + height) ||
    Math.min(width, height) < 1 ||
    Math.max(width, height) > PROTOTYPE_LIMITS.dimension
  )
    throw new PrototypeLimitError()
}

export function inspectPrototype(graph: SceneGraph): PrototypeSource {
  const choices: Screen[] = []
  const byId = new Map<string, SceneNode>()
  let count = 0
  for (const node of graph.getAllNodes()) {
    if (++count > 100000) throw new PrototypeLimitError()
    if (node.source.id) byId.set(node.source.id, node)
  }
  for (const page of graph.getPages()) {
    const first = startingFrame(page)
    function discover(parent: SceneNode, depth: number) {
      if (depth > 128) throw new PrototypeLimitError()
      for (const node of graph.getChildren(parent.id)) {
        if (!node.visible || node.opacity <= 0) continue
        if (['FRAME', 'COMPONENT', 'INSTANCE'].includes(node.type)) {
          if (node.width < 1 || node.height < 1) continue
          const flow = startingFlow(node)
          choices.push({
            node,
            page: page.name,
            flow,
            first: flow !== undefined || Boolean(first && node.source.id === first)
          })
        } else if (node.childIds.length) discover(node, depth + 1)
      }
    }
    discover(page, 0)
  }
  choices.sort((a, b) => Number(b.first) - Number(a.first))
  return { graph, choices, byId, screens: new Set(choices.map((c) => c.node.id)) }
}

function content(graph: SceneGraph, root: SceneNode) {
  const scrollOverride = screenOptions(root)?.scroll
  let scroll = root.source.fig.rawNodeFields.scrollDirection
  if (scrollOverride !== undefined) scroll = scrollOverride ? 'VERTICAL' : 'NONE'
  const basis = toLocal(graph, root)
  let { width, height } = root
  if (scroll === 'BOTH' || scroll === 'VERTICAL' || scroll === 'HORIZONTAL') {
    function bounds(parent: SceneNode, depth: number) {
      if (depth > 128) throw new PrototypeLimitError()
      for (const node of graph.getChildren(parent.id)) {
        if (!node.visible || node.opacity <= 0) continue
        const rect = polygon(graph, node, basis)
        for (let i = 0; i < rect.length; i += 2) {
          if (scroll !== 'VERTICAL') width = Math.max(width, Math.ceil(rect[i]))
          if (scroll !== 'HORIZONTAL') height = Math.max(height, Math.ceil(rect[i + 1]))
        }
        if (node.childIds.length && !clipsChildren(node)) bounds(node, depth + 1)
      }
    }
    bounds(root, 0)
  }
  checkSize(width, height)
  return { width, height }
}

function overlay(node: SceneNode) {
  const fields = node.source.fig.rawNodeFields
  const position = v.safeParse(overlayPositionSchema, fields.overlayPositionType)
  return {
    dismiss: fields.overlayBackgroundInteraction === 'CLOSE_ON_CLICK_OUTSIDE',
    position: position.success ? position.output : ('CENTER' as const)
  }
}

/** Traverse destinations in first-visit order. Native GUIDs and document node
 * identifiers are consumed here, never put in the deck or exported HTML. */
export function planPrototype(source: PrototypeSource, start: SceneNode): PlannedFrame[] {
  const { graph, byId, screens } = source
  if (!screens.has(start.id)) throw new Error('Missing start frame')
  const result: PlannedFrame[] = []
  const queue = [start]
  const dismissible = new Set<number>()
  const index = new Map([[start.id, 0]])
  const total = { actions: 0 }
  for (const root of queue) {
    const viewport = content(graph, root)
    const basis = toLocal(graph, root)
    const actions: PrototypeAction[] = []
    const current = result.length
    const clip = box(viewport)
    function resolve({ target, motion }: Reaction) {
      if (!target) return { ...motion, target: current }
      const destination = byId.get(target) ?? graph.getNode(target)
      if (!destination) return
      const screen = graph.closest(destination.id, (n) => screens.has(n.id))
      if (!screen) return
      if (motion.kind === 'scroll') {
        if (screen.id !== root.id) return
        const [x, y] = polygon(graph, destination, basis)
        return { ...motion, target: current, x: x + (motion.x ?? 0), y: y + (motion.y ?? 0) }
      }
      if (!index.has(screen.id)) {
        if (queue.length >= PROTOTYPE_LIMITS.frames) throw new PrototypeLimitError()
        index.set(screen.id, queue.length)
        queue.push(screen)
      }
      return { ...motion, target: index.get(screen.id) ?? 0 }
    }
    function visit(node: SceneNode, mask: number[], depth: number) {
      if (depth > 128) throw new PrototypeLimitError()
      const area = node.id === root.id ? mask : clipPolygon(polygon(graph, node, basis), mask)
      const zone = actions.length
      for (const reaction of reactions(node)) {
        if (reaction.motion.delay === undefined && !area.length) continue
        const action = resolve(reaction)
        if (!action) continue
        if (++total.actions > PROTOTYPE_LIMITS.actions || area.length > 128)
          throw new PrototypeLimitError()
        if (action.kind === 'open' && linkedActions(node)) dismissible.add(action.target)
        actions.push({ ...action, zone, label: node.name.slice(0, 160), points: area })
      }
      const next = clipsChildren(node) ? area : mask
      if (!next.length) return
      for (const child of graph.getChildren(node.id)) {
        if (child.visible && child.opacity > 0) visit(child, next, depth + 1)
      }
    }
    visit(root, clip, 0)
    result.push({
      node: root,
      details: {
        name: root.name.slice(0, 160),
        width: root.width,
        height: root.height,
        contentWidth: viewport.width,
        contentHeight: viewport.height,
        ...overlay(root),
        actions
      }
    })
  }
  for (const id of dismissible) {
    const frame = result[id]
    if (frame && frame.node.source.fig.rawNodeFields.overlayBackgroundInteraction === undefined)
      frame.details.dismiss = true
  }
  return result
}
