import type { Canvas } from '@open-pencil/canvaskit'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { getAxisAlignedWorldBounds, getWorldMatrix } from '@open-pencil/scene-graph/coordinate'

import type { EditorState } from '#core/editor/types'
import { stagedSlide } from '#core/editor/views/stage'
import { worldRectToScreen } from '#core/geometry'

import type { SkiaRenderer, RenderOverlays } from './skia'

/** Takes the slide on the stage for the frame about to be drawn. */
export function stageSlide(r: SkiaRenderer, state: EditorState, graph: SceneGraph): void {
  r.stagedSlideId = stagedSlide(graph, state)?.id ?? null
}

/** Leaves only the slide on the stage, if there is one, to what is drawn next. */
export function clipToStage(r: SkiaRenderer, canvas: Canvas, graph: SceneGraph): void {
  const slide = r.stagedSlideId ? graph.getNode(r.stagedSlideId) : undefined
  if (!slide) return
  const { x, y, width, height } = worldRectToScreen(r, getAxisAlignedWorldBounds(slide, graph))
  canvas.clipRect(r.ck.XYWHRect(x, y, width, height), r.ck.ClipOp.Intersect, true)
}

/** A staged deck already clips to one slide. Building an index of all
 * slides at this point can take longer than drawing the visible slide. */
export function drawsOneSlide(r: SkiaRenderer, graph: SceneGraph) {
  return !!r.stagedSlideId && graph.documentKind === 'slides' && graph.nodes.size > 500
}

export function drawStagedSlide(
  r: SkiaRenderer,
  canvas: Canvas,
  graph: SceneGraph,
  overlays: RenderOverlays
) {
  if (!drawsOneSlide(r, graph) || !r.stagedSlideId) return false
  const slide = graph.getNode(r.stagedSlideId)
  const row = slide?.parentId ? graph.getNode(slide.parentId) : undefined
  const grid = row?.parentId ? graph.getNode(row.parentId) : undefined
  // Only bypass the two layout containers when they do nothing but place
  // slides. Imported conventions with masks or effects take the normal path.
  if (
    !slide ||
    row?.type !== 'SLIDE_ROW' ||
    grid?.type !== 'SLIDE_GRID' ||
    grid.parentId !== r.pageId
  )
    return false
  if (!plainLayout(row) || !plainLayout(grid)) return false
  const parent = getWorldMatrix(row, graph)
  const saved = canvas.save()
  try {
    canvas.concat(parent)
    r.renderNode(canvas, graph, slide.id, overlays, 0, 0, parent)
  } finally {
    canvas.restoreToCount(saved)
  }
  return true
}

function plainLayout(node: SceneNode) {
  return (
    node.visible &&
    node.opacity === 1 &&
    !node.isMask &&
    !node.effects.length &&
    !node.fills.length &&
    !node.strokes.length &&
    !node.clipsContent
  )
}
