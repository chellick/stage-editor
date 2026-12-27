import type { PDFDocument } from '@open-pencil/canvaskit'
import type { SceneGraph } from '@open-pencil/scene-graph'

import type { SkiaRenderer } from '#core/canvas'
import { drawingExport } from '#core/canvas/images/exporting'
import { drawAtDetail } from '#core/canvas/images/sampling'
import { withExportPatternTiles } from '#core/canvas/patterns/tiles'
import { exportBudget } from '#core/io/export-session'
import { exportBounds, prepareSelectionRenderGraph } from '#core/io/formats/raster/render'
import { extractExportGraph } from '#core/io/subgraph'
import { withTextInkMeasurer } from '#core/text/ink'

import { linkPDFPages } from './annotations'
import { slidePageLinks, type PDFLinkPage } from './links'
import type { PDFPageSpec } from './plan'

/**
 * Resolution, in dots per inch of the page, of what PDF cannot draw as vectors and Skia draws as
 * an image: blurs, shadows, noise, and shader fills. Twice the page's own 72 points per inch.
 */
export const PDF_RASTER_DPI = 144
const POINTS_PER_INCH = 72
const PDF_RASTER_PIXELS_PER_POINT = PDF_RASTER_DPI / POINTS_PER_INCH

export interface PDFExportOptions {
  title?: string
}

export interface PDFExportResult {
  data: Uint8Array
  /** The pages written, in order. Pages with nothing visible are skipped. */
  pages: Array<{ label?: string; width: number; height: number }>
}

/**
 * A PDF with one page per spec, each sized to what its layers draw, drawn by the renderer as the
 * canvas draws them: text in its embedded fonts, searchable, and everything else as vectors where
 * PDF has them. Null when no page has anything visible. The renderer must have the pages' fonts
 * and layout ready, as `exportPDFDocument` prepares them.
 */
export function renderPagesToPDF(
  renderer: SkiaRenderer,
  graph: SceneGraph,
  specs: readonly PDFPageSpec[],
  options: PDFExportOptions = {}
): PDFExportResult | null {
  const writer = pdfWriter(renderer, graph, options)
  try {
    writer.draw(specs)
    return writer.finish()
  } finally {
    writer.close()
  }
}

/** All temporary renderer overrides end before yielding to the host. */
export async function renderPDFInBatches(
  renderer: SkiaRenderer,
  graph: SceneGraph,
  specs: readonly PDFPageSpec[],
  options: PDFExportOptions
) {
  const writer = pdfWriter(renderer, graph, options)
  const checkpoint = exportBudget()
  try {
    for (const spec of specs) {
      if (renderer.destroyed) throw new Error('The document was closed during PDF export')
      withTextInkMeasurer(
        (node) => renderer.measureTextInk(node),
        () => writer.draw([spec])
      )
      await checkpoint()
    }
    return writer.finish()
  } finally {
    writer.close()
  }
}

function pdfWriter(renderer: SkiaRenderer, graph: SceneGraph, options: PDFExportOptions) {
  const doc = new renderer.ck.PDFDocument(options.title ?? '', 'OpenPencil', PDF_RASTER_DPI)
  const pages: PDFExportResult['pages'] = []
  const links: (PDFLinkPage | undefined)[] = []
  function draw(specs: readonly PDFPageSpec[]) {
    renderer.withoutTextEdit(() =>
      drawingExport(renderer.images, null, () =>
        drawAtDetail(renderer, PDF_RASTER_PIXELS_PER_POINT, () => {
          for (const spec of specs) {
            const page = drawPage(doc, renderer, graph, spec)
            if (page) {
              pages.push(page.size)
              links.push(page.links)
            }
          }
        })
      )
    )
  }
  function finish() {
    if (pages.length === 0) {
      doc.abort()
      return null
    }
    const data = doc.close()
    // Null only for a document closed or aborted before, which this one is not.
    if (!data) throw new Error('The PDF document was closed before its pages were written')
    return { data: linkPDFPages(data, links), pages }
  }
  return { draw, finish, close: () => doc.delete() }
}

/** Draws the spec's layers on a page of their own, as PNG export draws them. */
function drawPage(doc: PDFDocument, renderer: SkiaRenderer, graph: SceneGraph, spec: PDFPageSpec) {
  const bounds = exportBounds(graph, spec.nodeIds)
  if (!bounds) return null
  const width = bounds.maxX - bounds.minX
  const height = bounds.maxY - bounds.minY
  if (width <= 0 || height <= 0) return null

  // Layers draw by themselves, without the page behind them, clipped by the frames around them.
  const { graph: exportGraph, pageId } = extractExportGraph(
    graph,
    {
      scope: 'selection',
      nodeIds: spec.nodeIds
    },
    { shareNodes: true }
  )
  if (!pageId) return null
  prepareSelectionRenderGraph(graph, exportGraph, pageId, spec.nodeIds)

  const canvas = doc.beginPage(width, height)
  if (!canvas) throw new Error('The PDF document was closed before its pages were drawn')
  canvas.translate(-bounds.minX, -bounds.minY)
  const target = { canvas, pdf: true, rasterPixelsPerDeviceUnit: PDF_RASTER_PIXELS_PER_POINT }
  withExportPatternTiles(renderer, exportGraph, () =>
    drawingExport(renderer.images, target, () =>
      renderer.renderSceneToCanvas(canvas, exportGraph, pageId)
    )
  )
  doc.endPage()
  return {
    size: { label: spec.label, width, height },
    links: slidePageLinks(renderer, graph, spec.nodeIds, bounds)
  }
}
