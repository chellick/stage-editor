import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { isDrawnPaint } from '@open-pencil/scene-graph/paints'
import { readLayerLink, resolveSlideTransition } from '@open-pencil/scene-graph/slides'

import { planSmartAnimate } from '#core/present/smart-animate/match'

import type { SlideBox } from './geometry'
import { add, all, attr, child, num, type Element } from './opc'
import type { PowerPointSlide } from './pictures'
import type { Entry } from './timeline'

/** Force a unique, common Morph name on each pair of corresponding exported layers.
 * Identical names in separate cards are not the same object. */
export function morphPairs(graph: SceneGraph, pages: PowerPointSlide[]) {
  const names = new Map<string, string>()
  let previous: SceneNode | undefined
  for (const page of pages) {
    const current = graph.getNode(page.root.id) ?? page.root
    if (current.slide?.skipped) continue
    if (previous && resolveSlideTransition(graph, previous)?.style === 'SMART_ANIMATE') {
      const plan = planSmartAnimate(graph, previous.id, current.id, new Map())
      for (const pair of plan?.matches ?? []) {
        if (pair.from.id === previous.id || pair.from.type !== pair.to.type) continue
        const key =
          names.get(pair.from.id) ??
          '!!' + String(names.size + 1) + ' ' + pair.from.name.slice(0, 128)
        names.set(pair.from.id, key)
        names.set(pair.to.id, key)
      }
    }
    previous = current
  }
  return names
}

const emu = (inch: number) => Math.round(inch * 914400)

function groupElement(parent: Element, id: string, name: string, box: SlideBox) {
  const group = add(parent, 'p:grpSp')
  const props = add(group, 'p:nvGrpSpPr')
  const nv = add(props, 'p:cNvPr', { id, name })
  add(props, 'p:cNvGrpSpPr')
  add(props, 'p:nvPr')
  const xfrm = add(add(group, 'p:grpSpPr'), 'a:xfrm')
  const offset = { x: emu(box.x), y: emu(box.y) }
  const size = { cx: emu(box.w), cy: emu(box.h) }
  // Child shapes are already in slide space. A matching child origin and extent
  // leave every point in place even when an animated group sits in another.
  add(xfrm, 'a:off', offset)
  add(xfrm, 'a:ext', size)
  add(xfrm, 'a:chOff', offset)
  add(xfrm, 'a:chExt', size)
  return { group, nv }
}

/** Assemble animated frames as real editable groups. PptxGenJS writes a flat
 * list and has no representation for a transparent container or its timeline. */
export function motionGroups(
  graph: SceneGraph,
  page: PowerPointSlide,
  root: Element,
  entries: Entry[]
) {
  if (!page.groups.size) return
  const tree = child(child(root, 'cSld'), 'spTree')
  if (!tree) return
  let last = 0
  for (const nv of all(tree, 'cNvPr')) last = Math.max(last, num(nv, 'id'))
  const holders = new Map<string, Element>()
  const grouped: Entry[] = []
  const roots = new Map<Element, Element>()
  const ordered = Array.from(tree.children)
  for (const item of entries) {
    if (!item.shape) continue
    const parents: SceneNode[] = []
    let cursor: SceneNode | undefined = item.node
    while (cursor && cursor.id !== page.root.id) {
      if (page.groups.has(cursor.id)) parents.push(cursor)
      cursor = cursor.parentId ? graph.getNode(cursor.parentId) : undefined
    }
    let holder: Element = tree
    for (const node of parents.reverse()) {
      const box = page.groups.get(node.id)
      if (!box) continue
      let group = holders.get(node.id)
      if (!group) {
        const id = String(++last)
        const made = groupElement(holder, id, node.name, box)
        group = made.group
        holders.set(node.id, group)
        if (holder === tree) roots.set(item.shape, group)
        grouped.push({ node, id, nv: made.nv })
      }
      holder = group
    }
    if (holder !== tree) holder.appendChild(item.shape)
  }
  for (const element of ordered) {
    const group = roots.get(element)
    if (group) tree.appendChild(group)
    else if (element.parentNode === tree) tree.appendChild(element)
  }
  for (const entry of grouped) entries.push(entry)
}

export function assignMorphNames(
  entries: Entry[],
  pairs: ReadonlyMap<string, string>,
  root: Element
) {
  if (!pairs.size) return
  const saved = all(root, 'slide').find((element) => element.prefix === 'sx')
  const groups = new Set(entries.filter((entry) => !entry.shape).map((entry) => entry.node.id))
  for (const entry of entries) {
    const name = pairs.get(entry.node.id)
    if (!name || !entry.nv || !saved) continue
    if (
      entry.shape &&
      entry.shape.parentNode !== child(child(root, 'cSld'), 'spTree') &&
      groups.has(entry.node.id)
    )
      continue
    add(saved, 'sx:matched', { id: entry.id, name: attr(entry.nv, 'name') })
    entry.nv.setAttribute('name', name)
  }
}

export function grouped(node: SceneNode) {
  if (!node.childIds.length) return false
  if (node.animation) return true
  return (
    (node.type === 'GROUP' || node.type === 'FRAME') &&
    !node.fills.some(isDrawnPaint) &&
    !node.strokes.some(isDrawnPaint) &&
    (node.childIds.length > 1 || !!readLayerLink(node))
  )
}
