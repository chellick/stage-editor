import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { slideRows } from '@open-pencil/scene-graph/slides'

import { extractPageContext, findPageId } from './subgraph'
import type { ExportRequest } from './types'

/** The layers an export draws, all on one page. */
export interface ExportNodes {
  pageId: string
  nodeIds: string[]
}

/** The one layer an export target names, or null for a document, page, or several layers. */
export function singleExportNode(target: ExportRequest['target']): string | null {
  if (target.scope === 'node') return target.nodeId
  if (target.scope === 'selection' && target.nodeIds.length === 1) return target.nodeIds[0]
  return null
}

/**
 * The page and layers an export request draws: a document's first page, a page's layers, or the
 * layers selected, which must stay on one page; null when the target is gone.
 */
export function resolveExportNodes(request: ExportRequest): ExportNodes | null {
  switch (request.target.scope) {
    case 'document': {
      const page = request.graph.getPages()[0]
      return { pageId: page.id, nodeIds: page.childIds }
    }
    case 'page': {
      const page = request.graph.getNode(request.target.pageId)
      if (!page) return null
      return { pageId: page.id, nodeIds: page.childIds }
    }
    case 'selection': {
      const first = request.target.nodeIds[0]
      if (!first) return null
      const pageId = findPageId(request.graph, first)
      if (!pageId) return null
      if (!request.target.nodeIds.every((nodeId) => findPageId(request.graph, nodeId) === pageId)) {
        throw new Error('Export selection must stay on a single page')
      }
      return { pageId, nodeIds: request.target.nodeIds }
    }
    case 'node':
      return resolveExportNodes({
        ...request,
        target: { scope: 'selection', nodeIds: [request.target.nodeId] }
      })
    default:
      return null
  }
}

/** A deck's slide an export makes a page or slide of, on the design page that holds it. */
export interface ExportSlide {
  pageId: string
  slide: SceneNode
}

/**
 * The deck's slides an export draws, in the deck's order: every slide of a document or page that
 * holds a deck, skipped ones included, or the layers selected when each is a slide. Null for any
 * other target, which exports as layers do.
 */
function deckSlides(request: ExportRequest): ExportSlide[] | null {
  const { graph, target } = request
  const ofPage = (pageId: string) =>
    slideRows(graph, pageId)
      .flat()
      .map((slide) => ({ pageId, slide }))
  let slides: ExportSlide[]
  if (target.scope === 'document') {
    slides = graph.getPages().flatMap((page) => ofPage(page.id))
  } else if (target.scope === 'page') {
    slides = ofPage(target.pageId)
  } else {
    const ids = target.scope === 'node' ? [target.nodeId] : target.nodeIds
    if (ids.length === 0 || !ids.every((id) => graph.getNode(id)?.type === 'SLIDE')) return null
    const named = new Set(ids)
    // The pages in the document's order, whatever order the slides were picked in.
    const holding = new Set(ids.flatMap((id) => findPageId(graph, id) ?? []))
    slides = graph
      .getPages()
      .filter((page) => holding.has(page.id))
      .flatMap((page) => ofPage(page.id).filter(({ slide }) => named.has(slide.id)))
  }
  return slides.length > 0 ? slides : null
}

/** Validate the whole list against the target before rendering or yielding.
 * An invalid list must never fall back to exporting every slide. */
export function resolveExportSlides(
  request: ExportRequest,
  slideIds?: readonly string[]
): ExportSlide[] | null {
  const slides = deckSlides(request)
  if (slideIds === undefined) return slides
  if (!Array.isArray(slideIds) || !slideIds.length)
    throw new Error('Choose at least one slide to export')
  const available = new Map(slides?.map((entry) => [entry.slide.id, entry]))
  const ordered: ExportSlide[] = []
  for (const id of slideIds) {
    const entry = available.get(id)
    if (!entry)
      throw new Error(
        'The export list includes a repeated slide or a slide outside the selected deck'
      )
    ordered.push(entry)
    available.delete(id)
  }
  return ordered
}

/** Rendering can lay out frames, changing their boxes. Isolate selected slides
 * and their component/pattern dependencies without copying unrelated assets.
 * Each retained layer owns its fields. Its nested styles and paints stay read-only. */
export function selectedSlideGraph(source: SceneGraph, pageId: string, nodeIds: string[]) {
  return extractPageContext(source, pageId, nodeIds, {
    shareNodes: true,
    ownLayers: new Set(source.nodes.keys())
  })
}
