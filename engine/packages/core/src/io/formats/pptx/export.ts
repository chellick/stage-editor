import type PptxGenJS from 'pptxgenjs'

import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import { imageDataURL } from '@open-pencil/scene-graph/images'
import TransformMatrix, { type Mat3 } from '@open-pencil/scene-graph/matrix'
import { isDrawnPaint } from '@open-pencil/scene-graph/paints'
import { slideSettings } from '@open-pencil/scene-graph/slides'
import { lineHeightPixels, styleRunPieces, textLengthPixels } from '@open-pencil/scene-graph/text'

import { isChartMark } from '#core/io/chart'
import { exportView, exportBudget } from '#core/io/export-session'
import { isTableCell } from '#core/io/table'
import { resolveExportSlides, selectedSlideGraph } from '#core/io/targets'
import { shownTextSlicer } from '#core/text/case'

import { chartObject } from './charts'
import { finishPresentation } from './finalize'
import { hasUnsupportedTransform, inch, nodeBox, nodeScale, pt } from './geometry'
import { nativeGradient } from './gradients'
import { grouped } from './groups'
import { linkDestination } from './links'
import { addPicture, objectName, type PowerPointSlide } from './pictures'
import { makeIsolatedRasterize } from './rasterize'
import { addSolidShadowShape } from './shadows'
import {
  effectiveRadius,
  firstVisibleFill,
  firstVisibleStroke,
  getSolidOffsetShadow,
  hasAsymmetricCorners,
  hex,
  isRounded,
  mapHAlign,
  mapShadow,
  mapVAlign,
  round2,
  transparency
} from './style'
import { tableObject } from './tables'
import type {
  PPTXExportOptions,
  PPTXExportStats,
  PPTXRasterize,
  PPTXRasterizeOptions
} from './types'
import { editableVector, isVectorOnlyContainer, type Contour } from './vector'
import { clippedArtwork, clipsOverflowingContent } from './vector-clip'

/** Each frame becomes one slide. Native shapes and colors stay editable,
 * while unsupported effects fall back to isolated raster layers. */
const BASE_SLIDE_WIDTH_IN = 13.333
const SIMPLE_BLENDS = new Set<SceneNode['blendMode']>(['NORMAL', 'PASS_THROUGH'])
/** Node types that map to native PPT shapes. Others recurse or fall back to PNG. */
const SHAPE_TYPES = new Set<SceneNode['type']>([
  'FRAME',
  'RECTANGLE',
  'ROUNDED_RECTANGLE',
  'ELLIPSE',
  'LINE',
  'STAR',
  'POLYGON',
  'VECTOR'
])
const CONTAINER_TYPES = new Set<SceneNode['type']>(['FRAME', 'GROUP', 'SECTION'])

interface ExportCtx {
  slide: PptxGenJS.Slide
  page: PowerPointSlide
  destinations: ReadonlyMap<string, number>
  graph: SceneGraph
  rasterize: PPTXRasterize
  /** frame px → slide inch conversion factor */
  pxPerInch: number
  /** world → slide-frame local space, so a rotated slide frame stays upright */
  toSlideSpace: Mat3
  offsetX: number
  offsetY: number
  contentFillsSlide: boolean
  fallbackScale: number
  stats: PPTXExportStats
}

export async function renderNodesToPPTX(
  graph: SceneGraph,
  _pageId: string,
  nodeIds: string[],
  options: PPTXExportOptions = {}
): Promise<Uint8Array | null> {
  if (options.slideIds !== undefined) {
    const picked = resolveExportSlides(
      { graph, target: { scope: 'selection', nodeIds } },
      options.slideIds
    )
    if (!picked) return null
    const ids = picked.map((entry) => entry.slide.id)
    return writePPTX(selectedSlideGraph(graph, picked[0].pageId, ids), ids, options)
  }
  const run = (view: SceneGraph) => writePPTX(view, nodeIds, options)
  return nodeIds.length >= 12 ? exportView(graph, run) : run(graph)
}

function setSlideSettings(slide: PptxGenJS.Slide, root: SceneNode, includeNotes: boolean) {
  const settings = slideSettings(root)
  if (includeNotes && settings?.notes) slide.addNotes(settings.notes)
  if (settings?.skipped) slide.hidden = true
}

async function writePPTX(graph: SceneGraph, nodeIds: string[], options: PPTXExportOptions) {
  const includeNotes = options.includeNotes !== false
  const roots = nodeIds
    .map((id) => graph.getNode(id))
    .filter((node): node is SceneNode => node?.visible === true)
  if (!roots.length) return null

  const { default: PptxGen } = await import('pptxgenjs')

  const first = roots[0]
  const firstWidth = Math.max(first.width, 1)
  const firstHeight = Math.max(first.height, 1)
  const slideW = firstWidth >= firstHeight ? BASE_SLIDE_WIDTH_IN : 7.5
  const slideH = slideW * (firstHeight / firstWidth)

  const pptx = new PptxGen()
  pptx.defineLayout({ name: 'SCENE', width: slideW, height: slideH })
  pptx.layout = 'SCENE'

  const rasterize = options.rasterize ?? makeIsolatedRasterize(graph, options.context)

  const stats: PPTXExportStats = { editable: 0, fallback: 0, skipped: 0, fallbackReasons: {} }

  const pages: PowerPointSlide[] = []
  const destinations = new Map(roots.map((root, index) => [root.id, index + 1]))
  const checkpoint = exportBudget()
  for (const { id } of roots) {
    await checkpoint()
    const root = graph.getNode(id)
    if (!root) continue
    const rootWidth = Math.max(root.width, 1)
    const rootHeight = Math.max(root.height, 1)
    const inchesPerPixel = Math.min(slideW / rootWidth, slideH / rootHeight)
    const contentWidth = rootWidth * inchesPerPixel
    const contentHeight = rootHeight * inchesPerPixel
    const offsetX = (slideW - contentWidth) / 2
    const offsetY = (slideH - contentHeight) / 2
    const slide = pptx.addSlide()
    const page = { root, pxPerInch: 1 / inchesPerPixel, groups: new Map(), objects: new Map() }
    pages.push(page)
    const ctx: ExportCtx = {
      page,
      destinations,
      slide,
      graph,
      rasterize,
      pxPerInch: 1 / inchesPerPixel,
      toSlideSpace:
        TransformMatrix.invert(getWorldMatrix(root, graph)) ?? TransformMatrix.identity(),
      offsetX,
      offsetY,
      contentFillsSlide: Math.abs(offsetX) < 1e-6 && Math.abs(offsetY) < 1e-6,
      fallbackScale: options.fallbackScale ?? 2,
      stats
    }

    setSlideSettings(slide, root, includeNotes)

    if (root.type !== 'FRAME' && root.type !== 'SLIDE') {
      // Non-frame root: export as a single image on its own slide.
      await addFallbackImage(ctx, root, root.opacity, `root node type ${root.type}`)
      continue
    }

    const contentFallbackReason = rootContentFallbackReason(ctx, root)
    if (contentFallbackReason) {
      await addFallbackImage(ctx, root, root.opacity, contentFallbackReason)
      continue
    }

    await addSlideFramePaint(ctx, root)

    for (const childId of root.childIds) {
      const child = graph.getNode(childId)
      if (child) await walkNode(ctx, child, root.opacity)
    }
  }

  const raw = (await pptx.write({ outputType: 'arraybuffer' })) as ArrayBuffer
  options.onStats?.(stats)
  return finishPresentation(
    new Uint8Array(raw),
    graph,
    pages,
    options.context?.renderer,
    includeNotes
  )
}

// ── Tree traversal ────────────────────────────────────────

async function walkNode(ctx: ExportCtx, node: SceneNode, inheritedOpacity: number): Promise<void> {
  if (!node.visible) {
    ctx.stats.skipped += 1
    return
  }
  const opacity = inheritedOpacity * node.opacity

  if (tableObject(ctx, node)) {
    ctx.stats.editable++
    for (const child of ctx.graph.getChildren(node.id)) {
      if (!isTableCell(child)) await walkNode(ctx, child, opacity)
    }
    return
  }
  if (chartObject(ctx, node)) {
    ctx.stats.editable++
    for (const child of ctx.graph.getChildren(node.id))
      if (!isChartMark(child)) await walkNode(ctx, child, opacity)
    return
  }
  if (await addPicture(ctx, node, opacity)) {
    for (const childId of node.childIds) {
      const child = ctx.graph.getNode(childId)
      if (child) await walkNode(ctx, child, opacity)
    }
    return
  }
  const fallbackReason = getFallbackReason(ctx, node)
  if (fallbackReason) {
    await addFallbackImage(ctx, node, opacity, fallbackReason)
    return
  }

  if (node.type === 'TEXT') {
    addEditableText(ctx, node, opacity)
    return
  }

  // Leaf with an image fill → native picture (movable/replaceable).
  if (isImageLeaf(node)) {
    await addFallbackImage(ctx, node, opacity, null)
    ctx.stats.editable += 1
    return
  }

  if (grouped(node)) ctx.page.groups.set(node.id, nodeBox(ctx, node))
  if (node.type === 'VECTOR') await addVector(ctx, node, opacity)
  else if (SHAPE_TYPES.has(node.type)) addEditableShape(ctx, node, opacity)

  if (CONTAINER_TYPES.has(node.type)) {
    for (const childId of node.childIds) {
      const child = ctx.graph.getNode(childId)
      if (child) await walkNode(ctx, child, opacity)
    }
  }
}

/**
 * Paints the slide frame itself. A plain solid fill becomes the slide
 * background; a stroke, corner radius or translucency still maps to a native
 * shape covering the slide. Only paint PPTX cannot express at all is
 * rasterized, and then *without* the frame's children — they are converted
 * natively right after, and baking them into the image too would draw every
 * element twice.
 */
async function addSlideFramePaint(ctx: ExportCtx, root: SceneNode): Promise<void> {
  if (await addPicture(ctx, root, root.opacity)) return
  const reason = rootRasterReason(root)
  if (reason) {
    await addFallbackImage(ctx, root, root.opacity, reason, { paintOnly: true })
    return
  }

  const bg = firstVisibleFill(root)
  const plainBackground =
    ctx.contentFillsSlide &&
    !root.strokes.some(isDrawnPaint) &&
    !root.effects.some((e) => e.visible && e.type === 'INNER_SHADOW') &&
    effectiveRadius(root) === 0
  if (bg && (bg.type === 'SOLID' || nativeGradient(bg)) && plainBackground) {
    ctx.slide.background = {
      color: hex(bg.color),
      transparency: transparency(root.opacity * bg.opacity * bg.color.a)
    }
    return
  }
  addEditableShape(ctx, root, root.opacity)
}

/** Why a slide frame's content must be rasterized as one composited image. */
function rootContentFallbackReason(ctx: ExportCtx, root: SceneNode): string | null {
  if (
    root.childIds.some((id) => {
      const child = ctx.graph.getNode(id)
      return child?.visible === true && child.isMask
    })
  ) {
    return 'contains mask'
  }
  if (clipsOverflowingContent(ctx.graph, root)) return 'clipped content'
  return null
}

/** Why a slide frame's own paint has to be rasterized. Null means it maps natively. */
function rootRasterReason(root: SceneNode): string | null {
  if (!SIMPLE_BLENDS.has(root.blendMode)) return 'blend mode'
  // A drop shadow on the slide frame paints outside the slide, where nothing is
  // visible — rasterizing the whole slide for it would only cost editability.
  if (root.effects.some((e) => e.visible && e.type !== 'DROP_SHADOW' && e.type !== 'INNER_SHADOW'))
    return 'blur effect'
  // A deck's slide wears its shadows only to stand out in the grid, so they are not its paint.
  const shadowReason = root.type === 'SLIDE' ? null : getShadowFallbackReason(root)
  if (shadowReason) return shadowReason
  if (hasAsymmetricCorners(root)) return 'asymmetric corners'
  if (root.strokes.filter(isDrawnPaint).length > 1) {
    return 'multiple strokes'
  }
  if (drawsNonSolidStroke(root)) {
    return 'non-solid stroke'
  }
  const fills = root.fills.filter(isDrawnPaint)
  if (fills.length > 1) return 'multiple fills'
  if (fills[0] && fills[0].type !== 'SOLID' && !nativeGradient(fills[0]))
    return 'non-solid frame background'
  return null
}

function getShadowFallbackReason(node: SceneNode): string | null {
  const shadows = node.effects.filter(
    (effect) => effect.visible && (effect.type === 'DROP_SHADOW' || effect.type === 'INNER_SHADOW')
  )
  if (shadows.length > 1) return 'multiple shadows'
  if (shadows.length === 0) return null
  const shadow = shadows[0]
  if (shadow.spread !== 0 && getSolidOffsetShadow(node) !== shadow) return 'shadow spread'
  return null
}

/** Why a node cannot be converted natively. Null means native conversion is possible. */
function getFallbackReason(ctx: ExportCtx, node: SceneNode): string | null {
  const commonReason = getCommonFallbackReason(ctx, node)
  if (commonReason) return commonReason
  if (node.type === 'TEXT') return getTextFallbackReason(node)
  if (node.type === 'VECTOR' && !editableVector(node)) return 'node type VECTOR'
  if (SHAPE_TYPES.has(node.type) || CONTAINER_TYPES.has(node.type)) {
    return getShapeFallbackReason(node)
  }
  return `node type ${node.type}`
}

function getCommonFallbackReason(ctx: ExportCtx, node: SceneNode): string | null {
  const { graph } = ctx
  if (hasUnsupportedTransform(ctx, node)) return 'unsupported transform'
  if (!SIMPLE_BLENDS.has(node.blendMode)) return 'blend mode'
  if (node.effects.some((e) => e.visible && e.type !== 'DROP_SHADOW' && e.type !== 'INNER_SHADOW'))
    return 'blur effect'
  const shadowReason = getShadowFallbackReason(node)
  if (shadowReason) return shadowReason
  if (hasAsymmetricCorners(node)) return 'asymmetric corners'
  if (node.strokes.filter(isDrawnPaint).length > 1) {
    return 'multiple strokes'
  }
  if (node.childIds.some((id) => graph.getNode(id)?.isMask)) return 'contains mask'
  if (clipsOverflowingContent(graph, node)) return 'clipped content'
  if (CONTAINER_TYPES.has(node.type) && isVectorOnlyContainer(graph, node)) return 'vector graphics'
  return null
}

function getTextFallbackReason(node: SceneNode): string | null {
  const fills = node.fills.filter(isDrawnPaint)
  if (fills.length > 1) return 'multiple text fills'
  if (fills[0] && fills[0].type !== 'SOLID' && !nativeGradient(fills[0]))
    return 'non-solid text fill'
  if (node.strokes.some(isDrawnPaint)) {
    return 'text stroke'
  }
  for (const run of node.styleRuns) {
    const runFills = run.style.fills?.filter(isDrawnPaint) ?? []
    if (
      runFills.length > 1 ||
      runFills.some((fill) => fill.type !== 'SOLID' && !nativeGradient(fill))
    ) {
      return 'unsupported text run fill'
    }
  }
  return null
}

function drawsNonSolidStroke(node: SceneNode): boolean {
  return node.strokes.some(
    (stroke) => isDrawnPaint(stroke) && stroke.type !== 'SOLID' && !nativeGradient(stroke)
  )
}

function getShapeFallbackReason(node: SceneNode): string | null {
  const visibleFills = node.fills.filter(isDrawnPaint)
  if (visibleFills.some((fill) => fill.type.startsWith('GRADIENT') && !nativeGradient(fill)))
    return 'gradient fill'
  if (visibleFills.length > 1) return 'multiple fills'
  if (drawsNonSolidStroke(node)) {
    return 'non-solid stroke'
  }
  // Image-fill leaves become native pictures at the call site; containers
  // with an image background fall back so children stay aligned.
  if (visibleFills.some((fill) => fill.type === 'IMAGE') && node.childIds.length > 0) {
    return 'image background container'
  }
  return null
}

function isImageLeaf(node: SceneNode): boolean {
  return node.childIds.length === 0 && node.fills.some((f) => f.visible && f.type === 'IMAGE')
}

// ── Native element conversion ─────────────────────────────

async function addVector(ctx: ExportCtx, node: SceneNode, opacity: number) {
  const clipped = await clippedArtwork(ctx.graph, node)
  if (clipped === null) await addFallbackImage(ctx, node, opacity, 'clipped vector')
  else if (!clipped || clipped.outline.length)
    addEditableShape(ctx, clipped?.shown ?? node, opacity, clipped?.outline)
}

function addEditableShape(
  ctx: ExportCtx,
  node: SceneNode,
  opacity: number,
  outline?: Contour[]
): void {
  const fill = firstVisibleFill(node)
  const stroke = firstVisibleStroke(node)
  if (!fill && !stroke) return // paintless container

  const box = nodeBox(ctx, node)
  const solidShadow = getSolidOffsetShadow(node)
  if (solidShadow) addSolidShadowShape(ctx, node, box, opacity, solidShadow)
  const common = {
    objectName: objectName(ctx.page, node, undefined, opacity, outline),
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
    rotate: box.rotate,
    flipH: box.flipH,
    shadow: solidShadow ? undefined : mapShadow(node, opacity),
    fill:
      fill?.type === 'SOLID'
        ? {
            color: hex(fill.color),
            transparency: transparency(opacity * fill.opacity * fill.color.a)
          }
        : { color: 'FFFFFF', transparency: 100 },
    line: stroke
      ? {
          color: hex(stroke.color),
          width: pt(ctx, stroke.weight),
          transparency: transparency(opacity * stroke.opacity * stroke.color.a),
          dashType: (stroke.dashPattern?.length ?? 0) > 0 ? ('dash' as const) : ('solid' as const)
        }
      : { color: 'FFFFFF', transparency: 100, width: 0 }
  }

  if (node.type === 'LINE') {
    const paint = stroke ?? fill
    if (!paint) return
    ctx.slide.addShape('line', {
      ...common,
      line: {
        color: hex(paint.color),
        width: Math.max(pt(ctx, stroke?.weight ?? node.height), 0.25),
        transparency: transparency(opacity * paint.opacity * paint.color.a)
      }
    })
  } else if (node.type === 'ELLIPSE') {
    ctx.slide.addShape('ellipse', common)
  } else if (isRounded(node)) {
    const scale = nodeScale(ctx, node)
    ctx.slide.addShape('roundRect', {
      ...common,
      rectRadius: Math.min(
        inch(ctx, effectiveRadius(node) * Math.min(scale.x, scale.y)),
        Math.min(box.w, box.h) / 2
      )
    })
  } else {
    ctx.slide.addShape('rect', common)
  }
  ctx.stats.editable += 1
}

function addEditableText(ctx: ExportCtx, node: SceneNode, opacity: number): void {
  if (!node.text) {
    ctx.stats.skipped += 1
    return
  }
  const box = nodeBox(ctx, node)
  const singleLine = node.maxLines === 1 || node.textAutoResize === 'WIDTH_AND_HEIGHT'

  const runs = buildTextRuns(ctx, node, opacity)
  const lineHeightPx = lineHeightPixels(node.lineHeight, node.fontSize)
  ctx.slide.addText(runs, {
    objectName: objectName(ctx.page, node, undefined, opacity),
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
    rotate: box.rotate,
    flipH: box.flipH,
    align: mapHAlign(node.textAlignHorizontal),
    valign: mapVAlign(node.textAlignVertical),
    margin: 0,
    wrap: !singleLine,
    // If the receiving app reflows text past the box, shrink to avoid layout
    // breakage; otherwise this has no effect.
    fit: 'shrink',
    lineSpacing: lineHeightPx != null ? pt(ctx, lineHeightPx) : undefined,
    shadow: mapShadow(node, opacity)
  })
  ctx.stats.editable += 1
}

/** Merges styleRuns with base style into PPT text runs (keeps partial styling editable). */
function buildTextRuns(ctx: ExportCtx, node: SceneNode, opacity: number): PptxGenJS.TextProps[] {
  const pieces = styleRunPieces(node.styleRuns, node.text.length)
  const shownSlice = shownTextSlicer(node)
  const segs = pieces.length > 0 ? pieces : [{ start: 0, end: 0, style: null }]

  const baseFill = firstVisibleFill(node)
  return segs.map((seg) => {
    const s = seg.style ?? {}
    // A run's own fills replace the layer's: one whose fills draw nothing draws nothing.
    const fill = s.fills ? (s.fills.find(isDrawnPaint) ?? null) : baseFill
    const fontSize = s.fontSize ?? node.fontSize
    const weight = s.fontWeight ?? node.fontWeight
    const deco = s.textDecoration ?? node.textDecoration
    return {
      text: shownSlice(seg.start, seg.end),
      options: {
        hyperlink: linkDestination(ctx.graph, ctx.destinations, s.hyperlink),
        fontFace: s.fontFamily ?? node.fontFamily,
        fontSize: round2(pt(ctx, fontSize)),
        bold: weight >= 600,
        italic: s.italic ?? node.italic,
        color: fill ? hex(fill.color) : '000000',
        transparency: fill ? transparency(opacity * fill.opacity * fill.color.a) : 100,
        charSpacing: charSpacingPt(
          ctx,
          textLengthPixels(s.letterSpacing ?? node.letterSpacing, fontSize)
        ),
        underline: deco === 'UNDERLINE' ? { style: 'sng' as const } : undefined,
        strike: deco === 'STRIKETHROUGH' ? ('sngStrike' as const) : undefined
      }
    }
  })
}

async function addFallbackImage(
  ctx: ExportCtx,
  node: SceneNode,
  opacity: number,
  reason: string | null,
  options?: PPTXRasterizeOptions
): Promise<void> {
  const data = await ctx.rasterize([node.id], ctx.fallbackScale, options)
  if (!data) {
    ctx.stats.skipped += 1
    return
  }
  const box = nodeBox(ctx, node)
  ctx.slide.addImage({
    objectName: objectName(ctx.page, node, undefined, opacity),
    data: imageDataURL(data),
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
    rotate: box.rotate,
    flipH: box.flipH,
    transparency: transparency(opacity)
  })
  if (reason) {
    ctx.stats.fallback += 1
    ctx.stats.fallbackReasons[reason] = (ctx.stats.fallbackReasons[reason] ?? 0) + 1
  }
}

// ── Unit and style mapping (exact formulas, no hand tuning) ──

/** letterSpacing px → PPT charSpacing (pt). Zero is omitted (default). */
function charSpacingPt(ctx: ExportCtx, px: number): number | undefined {
  if (!px) return undefined
  return round2(pt(ctx, px))
}
