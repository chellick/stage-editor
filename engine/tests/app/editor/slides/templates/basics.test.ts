import { afterEach, beforeAll, expect, test } from 'bun:test'

import { createDocumentGraph, createEditor, type Editor } from '@open-pencil/core'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { fontManager } from '@open-pencil/core/text'
import { colorToFill, colorToSRGBHex } from '@open-pencil/scene-graph/color'
import { slideRows } from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'
import { repoPath } from '@open-pencil/test-support/paths'
import { messageStores } from '@open-pencil/vue/i18n'

import { collections, templates } from '@/app/editor/slides/templates/designs'
import { insertTemplates } from '@/app/editor/slides/templates/instantiate'
import { applyTheme, slideTheme } from '@/app/editor/slides/themes'
import { slideDrawingDefaults } from '@/app/editor/slides/themes/drawing'
import { palette, preset, themeLabel, themes } from '@/app/editor/slides/themes/presets'

const editors: Editor[] = []
beforeAll(async () => {
  const inter = await Bun.file(repoPath('packages/core/assets/InterVariable.ttf')).arrayBuffer()
  for (const style of ['Regular', 'Bold']) await fontManager.markLoaded('Inter', style, inter)
})
afterEach(() => {
  for (const editor of editors.splice(0)) editor.dispose()
})

function open(graph = createDocumentGraph('slides', 'light')) {
  const editor = createEditor({ graph })
  editors.push(editor)
  return editor
}

function slides(editor: Editor) {
  return slideRows(editor.graph, editor.state.currentPageId).flat()
}

function layouts(id: string) {
  const entry = expectDefined(collections().find((item) => item.id === id))
  return templates(entry, preset(id))
}

test('white and black lead the gallery while older decks keep their fallback colors', () => {
  const ids = ['white', 'black', 'light', 'dark']
  expect(themes.slice(0, 4).map((t) => t.id)).toEqual(ids)
  expect(
    collections()
      .slice(0, 4)
      .map((t) => t.id)
  ).toEqual(ids)
  expect(preset('missing')).toBe(preset('light'))
  expect(palette(preset('dark'), 'paper')).toBe('#202026')
  expect(palette(preset('local'), 'muted')).toBe('#CFCFCF')
  expect(preset('light').paints.find((item) => item.id === 'mist')?.alpha).toBe(0.5)
  const labels = { ...messageStores.slideTheme.get(), white: 'Белый', black: 'Чёрный' }
  expect(themeLabel(preset('white'), labels)).toBe('Белый')
  expect(themeLabel(preset('black'), labels)).toBe('Чёрный')
  expect(themeLabel({ ...preset('black'), name: 'Midnight' }, labels)).toBe('Midnight')
})

for (const id of ['white', 'black']) {
  test(id + ' has a full editable set of layouts bound to one local style collection', async () => {
    const theme = preset(id)
    const designs = layouts(id)
    const paper = id === 'white' ? '#FFFFFF' : '#000000'
    const ink = id === 'white' ? '#000000' : '#FFFFFF'
    expect(palette(theme, 'ink')).toBe(ink)
    expect(palette(theme, 'paper')).toBe(paper)
    expect(theme.styles.every((style) => style.family === 'Inter')).toBe(true)
    const count = id === 'white' ? 60 : 62
    const media = designs.filter((d) => d.id === 'screening' || d.id === 'media-pair')
    expect(
      media.map((d) => d.parts.filter((part) => 'placeholder' in part && part.placeholder).length)
    ).toEqual(id === 'black' ? [1, 2] : [])
    const extra = designs.filter((d) => d.id.startsWith('essentials-'))
    expect(extra).toHaveLength(18)
    const charts = extra.flatMap((d) => d.parts.filter((p) => p.type === 'CHART'))
    expect(charts).toHaveLength(7)
    expect(new Set(charts.map((p) => p.chart.kind)).size).toBe(6)
    expect(
      designs.filter((d) => !media.includes(d) && !extra.includes(d)).map((d) => d.id)
    ).toEqual(layouts('light').map((d) => d.id))
    expect(new Set(designs.map((d) => d.id)).size).toBe(count)
    expect(designs.every((d) => d.paper === 'paper')).toBe(true)
    const editor = open()
    const { graph } = editor
    const [blank] = slides(editor)
    expect(await insertTemplates(editor, designs, theme, blank.id)).toBe(true)
    const inserted = slides(editor)
    expect(inserted).toHaveLength(count)
    expect(graph.variables.size).toBe(23)
    const installed = slideTheme(graph, inserted[0])
    expect(installed.styles).toHaveLength(8)
    expect(installed.styles.every((s) => s.ref && graph.getSharedStyleNode(s.ref, 'TEXT'))).toBe(
      true
    )
    const background = expectDefined(installed.paints.find((p) => p.id === 'paper')?.ref)
    expect(background).toBeTruthy()
    for (const slide of inserted) {
      expect(slide.boundVariables['fills/0/color']).toBe(background)
      expect(colorToSRGBHex(slide.fills[0].color, graph.documentColorSpace).toUpperCase()).toBe(
        paper
      )
    }
    const [frame] = graph.getChildren(inserted[0].id)
    const [title] = graph.getChildren(frame.id)
    expect(title.type).toBe('TEXT')
    expect(title.textStyleId).toBe(expectDefined(installed.styles[0].ref))
    expect(colorToSRGBHex(title.fills[0].color, graph.documentColorSpace).toUpperCase()).toBe(ink)
    const next = slideDrawingDefaults(graph, 'SLIDE', inserted[0].id, 'after-slide')
    expect(next?.boundVariables?.['fills/0/color']).toBe(background)
    editor.undo.undo()
    expect(slides(editor)).toHaveLength(1)
    expect(graph.variables.size).toBe(0)
    editor.undo.redo()
    expect(slides(editor)).toHaveLength(count)
    expect(graph.variables.size).toBe(23)
  })
}

test('an imported black slide switches ink and paper together without changing custom backgrounds', () => {
  const editor = open()
  const { graph } = editor
  const [slide] = slides(editor)
  const second = expectDefined(editor.addSlide(slide.id))
  const dark = colorToFill('#000000')
  const light = colorToFill('#FFFFFF')
  const custom = colorToFill('#88D2DD')
  graph.updateNode(slide.id, { fills: [dark] })
  graph.updateNode(second, { fills: [custom] })
  const title = graph.createNode('TEXT', slide.id, { text: 'Title', fills: [light] })
  applyTheme(editor, slide.id, preset('white'), 'all')
  expect(slide.fills[0].color).toEqual(light.color)
  expect(title.fills[0].color).toEqual(dark.color)
  expect(graph.getNode(second)?.fills[0].color).toEqual(custom.color)
  editor.undo.undo()
  expect(graph.getNode(slide.id)?.fills[0].color).toEqual(dark.color)
})

test('changing the basic style after reopening preserves edits and linked text styles', async () => {
  const source = open()
  await insertTemplates(source, layouts('white').slice(0, 2), preset('white'), slides(source)[0].id)
  const saved = await exportFigFile(source.graph)
  const editor = open(await parseFigFile(saved.slice().buffer))
  const { graph } = editor
  const [first, second] = slides(editor)
  const [frame] = graph.getChildren(first.id)
  const [title] = graph.getChildren(frame.id)
  graph.updateNode(title.id, { text: 'Наша встреча' })
  applyTheme(editor, first.id, preset('black'), 'current')
  expect(slideTheme(graph, first).id).toBe('black')
  expect(slideTheme(graph, second).id).toBe('white')
  expect(title.text).toBe('Наша встреча')
  expect(title.textStyleId).toBe(expectDefined(slideTheme(graph, first).styles[0].ref))
  expect(colorToSRGBHex(title.fills[0].color, graph.documentColorSpace).toUpperCase()).toBe(
    '#FFFFFF'
  )
  expect(colorToSRGBHex(first.fills[0].color, graph.documentColorSpace).toUpperCase()).toBe(
    '#000000'
  )
  editor.undo.undo()
  expect(slideTheme(graph, slides(editor)[0]).id).toBe('white')
})
