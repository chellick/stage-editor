import type { SceneNode } from '@open-pencil/scene-graph'
import { createSlide, renumberSlides, slideGrid, slideRows } from '@open-pencil/scene-graph/slides'

import { createDocumentGraph } from '#core/editor/document-settings'
import { readSpeakerNotes } from '#core/io/formats/pptx/notes'
import {
  attr,
  child,
  children,
  num,
  path,
  PresentationPackage,
  reference,
  yes,
  type Part
} from '#core/io/formats/pptx/opc'
import type { ReadDocumentInput } from '#core/io/types'
import { computeLayout } from '#core/layout'

import type { SlideContext } from './context'
import { picture } from './media'
import { animations, mediaTimings, slideProperties, transitions } from './motion'
import { readShapes } from './shapes'
import { paints, solid, themeColors } from './theme'

function background(ctx: SlideContext) {
  for (const part of [ctx.source, ctx.layout, ctx.master]) {
    const bg = path(part?.root, 'cSld', 'bg')
    if (!part || !bg) continue
    const props = child(bg, 'bgPr')
    const image = picture(ctx, part, child(props, 'blipFill'))
    if (image) return [image]
    const fills = paints(ctx, props, ctx.viewport ?? ctx.slide)
    if (fills) return fills
    const ref = child(bg, 'bgRef')
    if (ref) return [solid(ctx, ref, 'bg1')]
  }
  return [solid(ctx, null, 'bg1')]
}

export function readPPTXDocument(input: ReadDocumentInput) {
  const archive = new PresentationPackage(input.data)
  const presentation = archive.main()
  const { cx, cy } = slideSize(presentation)
  const graph = createDocumentGraph('slides', 'light')
  const page = graph.getPages()[0]
  const grid = slideGrid(graph, page.id)
  const first = slideRows(graph, page.id).flat()[0]
  const row = first?.parentId
  if (!grid || !row) throw new Error('Unable to create slide grid')
  const slides = children(child(presentation.root, 'sldIdLst'), 'sldId')
  if (!slides.length || slides.length > 10000) throw new Error('Invalid PowerPoint slide count')
  const assets = new Map<string, string>()
  const layers = slides.map((_, index) => (index ? createSlide(graph, row) : first))
  const order = layers.map((slide) => slide.id)
  const byPart = new Map<string, string>()
  slides.forEach((entry, index) => {
    const file = presentation.rels.get(reference(entry))?.file
    if (file) byPart.set(file, order[index])
  })
  let previous: SceneNode | undefined
  for (const [index, entry] of slides.entries()) {
    const source = archive.read(presentation.rels.get(reference(entry))?.file)
    if (!source || source.root.localName !== 'sld')
      throw new Error('Missing PowerPoint slide ' + (index + 1))
    const layout = archive.related(source, 'slideLayout')
    const master = archive.related(layout, 'slideMaster')
    const theme = archive.related(master, 'theme') ?? archive.related(presentation, 'theme')
    const extra = slideProperties(source.root)
    const defaultScale = Math.min(1920 / Math.max(cx, cy), 1080 / Math.min(cx, cy))
    const width = num(extra, 'width')
    const fallback = width >= 1 && width < 100000 ? width / cx : defaultScale
    const original = viewport(extra, cx, cy, fallback)
    const { scale } = original
    const slide = layers[index]
    const ctx: SlideContext = {
      targets: { order, byPart, index },
      graph,
      archive,
      source,
      slide,
      layout,
      master,
      presentation,
      theme,
      scale,
      viewport: original,
      assets,
      timing: mediaTimings(source.root),
      shapes: new Map(),
      ...themeColors(theme, master, layout, source)
    }
    const skipped = !yes(source.root, 'show', true)
    const settings = {
      skipped,
      ...readSpeakerNotes(archive.related(source, 'notesSlide')),
      transition: null
    }
    graph.updateNode(slide.id, {
      width: original.width,
      height: original.height,
      fills: background(ctx),
      slide: settings
    })
    if (yes(source.root, 'showMasterSp', true)) {
      if (yes(layout?.root, 'showMasterSp', true)) readShapes(ctx, master)
      readShapes(ctx, layout)
    }
    readShapes(ctx, source)
    animations(ctx)
    transitions(ctx, previous)
    if (!skipped) previous = slide
  }
  renumberSlides(graph, page.id)
  computeLayout(graph, grid.id)
  return graph
}

function slideSize(presentation: Part) {
  const size = child(presentation.root, 'sldSz')
  const cx = num(size, 'cx', 12192000)
  const cy = num(size, 'cy', 6858000)
  if (cx <= 0 || cy <= 0 || cx / cy > 100 || cy / cx > 100)
    throw new Error('Invalid PowerPoint slide dimensions')
  return { cx, cy }
}

// PowerPoint has a single page size. Fit mixed layouts on that page, then
// reverse the letterbox offset when returning a Stage presentation to the editor.
function viewport(
  extra: ReturnType<typeof slideProperties>,
  cx: number,
  cy: number,
  fallback: number
) {
  const w = num(extra, 'sourceWidth')
  const h = num(extra, 'sourceHeight')
  const valid = w >= 1 && h >= 1 && w < 100000 && h < 100000 && Math.max(w / h, h / w) <= 100
  const width = valid ? w : cx * fallback,
    height = valid ? h : cy * fallback
  const scale = valid ? Math.max(width / cx, height / cy) : fallback
  return {
    x: (cx - width / scale) / 2,
    y: (cy - height / scale) / 2,
    width,
    height,
    scale,
    backgroundShape: attr(extra, 'backgroundShape')
  }
}
