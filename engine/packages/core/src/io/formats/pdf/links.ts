import type { HyperlinkTarget, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import {
  intersectVisualBounds,
  transformedRectBounds,
  type VisualBounds
} from '@open-pencil/scene-graph/geometry'
import { clipsChildren } from '@open-pencil/scene-graph/node-defaults'
import type { Rect } from '@open-pencil/scene-graph/primitives'
import { readLayerLink } from '@open-pencil/scene-graph/slides'

import type { SkiaRenderer } from '#core/canvas'
import { rangeRects } from '#core/canvas/text-matches/stage'

export interface PDFLink {
  rect: [number, number, number, number]
  target: { slide: string } | { url: string }
}
export interface PDFLinkPage {
  slide: string
  links: PDFLink[]
}
function destination(graph: SceneGraph, link: HyperlinkTarget) {
  if (link.type === 'NODE') {
    const slide = graph.closest(link.value, (node) => node.type === 'SLIDE')
    return slide ? { slide: slide.id } : null
  }
  if (!/^(?:https?:\/\/|mailto:|tel:)/i.test(link.value)) return null
  try {
    return { url: new URL(link.value).href }
  } catch {
    return null
  }
}

function local(node: SceneNode): Rect {
  return { x: 0, y: 0, width: node.width, height: node.height }
}

/** Link rectangles follow the same world-to-page translation used for drawing.
 * The PDF coordinate origin is the lower left. Keep only the visible area of
 * links inside clipping frames, and use glyph ranges for individual text runs. */
export function slidePageLinks(
  renderer: SkiaRenderer,
  graph: SceneGraph,
  nodeIds: string[],
  page: VisualBounds
): PDFLinkPage | undefined {
  if (nodeIds.length !== 1) return
  const slide = graph.getNode(nodeIds[0])
  if (slide?.type !== 'SLIDE') return
  const links: PDFLink[] = []
  function insert(node: SceneNode, clip: VisualBounds, link: HyperlinkTarget, rects: Rect[]) {
    const target = destination(graph, link)
    if (!target) return
    const matrix = getWorldMatrix(node, graph)
    for (const rect of rects) {
      const box = intersectVisualBounds(clip, transformedRectBounds(matrix, rect))
      if (!box || !(box.maxX > box.minX && box.maxY > box.minY)) continue
      links.push({
        target,
        rect: [
          box.minX - page.minX,
          page.maxY - box.maxY,
          box.maxX - page.minX,
          page.maxY - box.minY
        ]
      })
    }
  }
  function visit(node: SceneNode, clip: VisualBounds) {
    if (!node.visible || node.opacity <= 0 || node.isMask) return
    if (node.childIds.length) {
      const inside = clipsChildren(node)
        ? intersectVisualBounds(
            clip,
            transformedRectBounds(getWorldMatrix(node, graph), local(node))
          )
        : clip
      if (inside) {
        for (let i = node.childIds.length - 1; i >= 0; i--) {
          const child = graph.getNode(node.childIds[i])
          if (child) visit(child, inside)
        }
      }
    }
    if (node.type === 'TEXT') {
      for (const run of node.styleRuns) {
        const link = run.style.hyperlink
        if (!link || !link.value || run.length <= 0) continue
        const rects = rangeRects(renderer, node, { start: run.start, end: run.start + run.length })
        insert(node, clip, link, rects)
      }
    }
    const link = readLayerLink(node)
    if (link) insert(node, clip, link, [local(node)])
  }
  visit(slide, page)
  return { slide: slide.id, links }
}
