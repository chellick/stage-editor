import type { HyperlinkTarget, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { readLayerLink } from '@open-pencil/scene-graph/slides'

import type { MediaPackage } from './embedded'
import type { SlideContext } from './import/context'
import { add, attr, child, reference, REL, type Element, type Part } from './opc'

/** Order comes from the presentation, independent of slide part filenames.
 * Resolve forward links without keeping the contents of all pages in memory. */
export interface SlideTargets {
  byPart: ReadonlyMap<string, string>
  order: readonly string[]
  index: number
}

export function linkDestination(
  graph: SceneGraph,
  pages: ReadonlyMap<string, number>,
  target?: HyperlinkTarget | null
) {
  if (!target) return
  if (target.type === 'URL')
    return /^(?:https?:\/\/|mailto:)/i.test(target.value) ? { url: target.value } : undefined
  const root = graph.closest(target.value, (node) => pages.has(node.id))
  const slide = root && pages.get(root.id)
  if (slide) return { slide }
}

function relative(action: string, { index, order }: SlideTargets) {
  switch (action.toLowerCase()) {
    case 'ppaction://hlinkshowjump?jump=firstslide':
      return order[0]
    case 'ppaction://hlinkshowjump?jump=lastslide':
      return order.at(-1)
    case 'ppaction://hlinkshowjump?jump=nextslide':
      return order[index + 1]
    case 'ppaction://hlinkshowjump?jump=previousslide':
      return order[index - 1]
  }
}

function owner(ctx: SlideContext, element: Element): Part | undefined {
  return [ctx.source, ctx.layout, ctx.master, ctx.presentation].find(
    (part) => part?.root.ownerDocument === element.ownerDocument
  )
}

/** A DrawingML link can point to another slide part, use presentation-relative
 * navigation, or refer to a public web or mail address. Ignore program actions. */
export function hyperlink(
  ctx: SlideContext,
  element: Element | undefined
): HyperlinkTarget | undefined {
  if (!element) return
  const action = attr(element, 'action').toLowerCase()
  if (action && action !== 'ppaction://hlinksldjump') {
    const id = relative(action, ctx.targets)
    return id ? { type: 'NODE', value: id } : undefined
  }
  const rel = owner(ctx, element)?.rels.get(reference(element))
  if (rel?.type === 'hyperlink' && rel.link && !action) return { type: 'URL', value: rel.link }
  if (rel?.type !== 'slide' || !rel.file) return
  const id = ctx.targets.byPart.get(rel.file)
  return id ? { type: 'NODE', value: id } : undefined
}

/** Shapes and pictures store their click on cNvPr, separately from any
 * individual text runs. Embedded media keeps its native play action. */
export function writeLayerLink(
  doc: MediaPackage,
  graph: SceneGraph,
  pages: ReadonlyMap<string, number>,
  node: SceneNode,
  nv: Element
) {
  const destination = linkDestination(graph, pages, readLayerLink(node))
  if (!destination || child(nv, 'hlinkClick')) return
  const Id = 'rId' + String(doc.nextId++)
  const internal = 'slide' in destination
  if (internal)
    add(doc.rels, 'Relationship', {
      Id,
      Type: REL + '/slide',
      Target: 'slide' + destination.slide + '.xml'
    })
  else
    add(doc.rels, 'Relationship', {
      Id,
      Type: REL + '/hyperlink',
      Target: destination.url,
      TargetMode: 'External'
    })
  add(nv, 'a:hlinkClick', {
    'r:id': Id,
    ...(internal && { action: 'ppaction://hlinksldjump' })
  })
  // xmldom supports the core DOM methods only. This element must precede extLst.
  const extensions = child(nv, 'extLst')
  if (extensions) nv.appendChild(extensions)
}
