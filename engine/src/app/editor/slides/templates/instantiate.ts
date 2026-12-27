import type { Editor, SlideLayout } from '@open-pencil/core'
import { renderChart, renderTable } from '@open-pencil/core/io'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { slideSettings } from '@open-pencil/scene-graph/slides'
import { messageStores } from '@open-pencil/vue/i18n'

import { saveAsset } from '@/app/editor/slides/media/actions'
import {
  deckThemes,
  installTheme,
  linkedPaint,
  partInfo,
  prepareTheme,
  setThemeData,
  textAttributes
} from '@/app/editor/slides/themes'
import { palette, textWith, type DeckTheme } from '@/app/editor/slides/themes/presets'

import type { Design, Part } from './designs'
import { preparePhotos } from './editions/photographs'

function instantiate(
  graph: SceneGraph,
  slide: SceneNode,
  design: Design,
  theme: DeckTheme,
  photos: Awaited<ReturnType<typeof preparePhotos>>
) {
  const sx = slide.width / 1920,
    sy = slide.height / 1080,
    scale = Math.min(sx, sy)
  const t = messageStores.gallery.get()
  setThemeData(graph, slide, theme)
  graph.updateNode(slide.id, linkedPaint(graph, theme, design.paper))
  function draw(parent: SceneNode, part: Part) {
    const box = { x: part.x * sx, y: part.y * sy, width: part.width * sx, height: part.height * sy }
    if (part.type === 'STACK') {
      const frame = graph.createNode('FRAME', parent.id, {
        ...box,
        name: part.layers[0]?.value ?? t.heading,
        clipsContent: false,
        fills: [],
        layoutMode: 'VERTICAL',
        primaryAxisSizing: 'HUG',
        counterAxisSizing: 'FIXED',
        itemSpacing: part.gap * scale
      })
      for (const row of part.layers) draw(frame, row)
    } else if (part.type === 'TEXT') {
      const level = textWith(theme, part.style)
      graph.createNode('TEXT', parent.id, {
        ...box,
        name: level.name,
        text: part.value,
        textAutoResize: 'HEIGHT',
        textAlignHorizontal: part.align,
        layoutAlignSelf: parent.type === 'FRAME' ? 'STRETCH' : 'AUTO',
        ...textAttributes(level, scale * part.scale),
        ...linkedPaint(graph, theme, part.color),
        pluginData: partInfo({ text: part.style, color: part.color, scale: part.scale * scale })
      })
    } else if (part.type === 'TABLE') {
      const frame = graph.createNode('FRAME', parent.id, {
        ...box,
        name: design.title,
        clipsContent: false,
        fills: []
      })
      renderTable(graph, frame, { ...part.table, fontSize: part.table.fontSize * scale })
    } else if (part.type === 'CHART') {
      const frame = graph.createNode('FRAME', parent.id, {
        ...box,
        name: design.title,
        clipsContent: false,
        fills: []
      })
      renderChart(graph, frame, part.chart)
    } else if (part.image) {
      const asset = photos.get(part.image)
      if (!asset) throw new Error(t.unavailable)
      graph.createNode(part.type, parent.id, {
        ...box,
        ...saveAsset(graph, { pluginData: [] }, asset)
      })
    } else {
      graph.createNode(part.type, parent.id, {
        ...box,
        name: part.placeholder ? t.image : part.type === 'ELLIPSE' ? 'Ellipse' : 'Rectangle',
        cornerRadius: part.radius * scale,
        opacity: part.opacity ?? 1,
        ...linkedPaint(graph, theme, part.color),
        pluginData: partInfo({ color: part.color, placeholder: part.placeholder })
      })
    }
  }
  for (const part of design.parts) draw(slide, part)
  const settings = slideSettings(slide)
  if (settings && design.notes !== undefined)
    graph.updateNode(slide.id, { slide: { ...settings, notes: design.notes } })
}
export async function insertTemplates(
  editor: Editor,
  designs: Design[],
  theme: DeckTheme,
  blankId?: string,
  stillCurrent?: () => boolean
) {
  const graph = editor.graph
  const page = editor.state.currentPageId
  const [photos] = await Promise.all([preparePhotos(designs), prepareTheme(theme)])
  if (
    editor.graph !== graph ||
    page !== editor.state.currentPageId ||
    editor.state.presentation ||
    (stillCurrent && !stillCurrent())
  )
    return false
  let local: DeckTheme | undefined
  const source = deckThemes(editor).get(theme.id) ?? theme
  const layouts: SlideLayout[] = designs.map((design) => ({
    background: palette(theme, design.paper),
    layers: [],
    instantiate: (target, slide) => {
      local ??= installTheme(target, source)
      instantiate(target, slide, design, local, photos)
    }
  }))
  const ids = editor.addSlideLayouts(layouts, blankId)
  if (ids?.length) {
    editor.setTool('SELECT')
    editor.requestRender()
    return true
  }
  return false
}
