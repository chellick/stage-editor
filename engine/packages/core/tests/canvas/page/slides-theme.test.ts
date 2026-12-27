import { afterEach, describe, expect, test } from 'bun:test'

import { pixelAt } from '#core-tests/canvas/renderer/tiles/helpers'

import { createDocumentGraph, createEditor, type Editor } from '@open-pencil/core'
import { resolveCanvasPageColor, SkiaRenderer } from '@open-pencil/core/canvas'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { createSlide, slideRows } from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

import { PAGE_DEFAULT_BACKGROUNDS } from '#core/constants'
import { getPageColor } from '#core/figma-api/page-backgrounds'

const ck = await getCanvasKit()
const width = 320
const height = 180
const dark = [30, 30, 30, 255]
const light = [245, 245, 245, 255]
const paper = [255, 255, 255, 255]
const active: { editor: Editor; renderer: SkiaRenderer }[] = []
afterEach(() => {
  for (const { editor, renderer } of active.splice(0)) {
    editor.dispose()
    renderer.destroy()
  }
})

function deck(theme: 'light' | 'dark') {
  const graph = createDocumentGraph('slides', theme)
  const [page] = graph.getPages()
  const [first] = slideRows(graph, page.id).flat()
  const row = expectDefined(graph.getNode(expectDefined(first.parentId)))
  const second = createSlide(graph, row.id)
  for (const id of [row.id, expectDefined(row.parentId)])
    graph.updateNode(id, { layoutMode: 'NONE', x: 0, y: 0, width, height })
  graph.updateNode(first.id, { x: 20, y: 50, width: 100, height: 80 })
  graph.updateNode(second.id, { x: 200, y: 50, width: 100, height: 80 })
  return { graph, first, second, page }
}

function setup() {
  const editor = createEditor()
  const renderer = new SkiaRenderer(ck, expectDefined(ck.MakeSurface(width, height)))
  active.push({ editor, renderer })
  const { state } = editor
  function draw(layer: 'full' | 'scene' | 'overlays' = 'full') {
    state.panX = 0
    state.panY = 0
    state.zoom = 1
    renderer.renderFromEditorState(state, editor.graph, null, width, height, false, layer)
    if (layer !== 'scene') return
    for (let i = 0; renderer.tiledScenePending && i < 12; i++)
      renderer.renderFromEditorState(state, editor.graph, null, width, height, false, layer)
    expect(renderer.tiledScenePending).toBe(false)
  }
  const pixel = (x: number) => pixelAt(ck, renderer.surface, x, 90)
  return { editor, state, renderer, draw, pixel }
}

describe('slide workspace theme', () => {
  for (const layer of ['full', 'scene'] as const) {
    test(
      layer +
        ' changes the grid and staged margins without changing slide paint or canvas generation',
      () => {
        const { editor, state, draw, pixel } = setup()
        const { graph, first } = deck('light')
        editor.replaceGraph(graph)
        const saved = structuredClone(graph.nodes)
        const version = state.canvasVersion
        for (const focused of [null, first.id, null]) {
          state.focusedSlideId = focused
          for (const theme of ['light', 'dark', 'light', 'dark'] as const) {
            state.theme = theme
            draw(layer)
            const background = theme === 'dark' ? dark : light
            expect(pixel(160)).toEqual(background)
            expect(pixel(70)).toEqual(paper)
            expect(pixel(250)).toEqual(focused ? background : paper)
          }
        }
        expect(state.canvasVersion).toBe(version)
        expect(graph.nodes).toEqual(saved)
        expect(state.pageColor).toEqual(PAGE_DEFAULT_BACKGROUNDS.light)
      }
    )
  }

  test('an opened deck keeps its saved page color while the display follows the viewer', () => {
    const { editor, state, draw, pixel, renderer } = setup()
    for (const saved of ['dark', 'light'] as const) {
      const { graph, page, second } = deck(saved)
      graph.documentColorSpace = 'display-p3'
      state.theme = saved === 'dark' ? 'light' : 'dark'
      editor.replaceGraph(graph)
      state.focusedSlideId = second.id
      expect(state.pageColor).toEqual(getPageColor(page))
      draw('scene')
      expect(pixel(70)).toEqual(saved === 'dark' ? light : dark)
      expect(pixel(250)).toEqual(paper)
      expect(getPageColor(page)).toEqual(PAGE_DEFAULT_BACKGROUNDS[saved])
      draw('overlays')
      expect(renderer.pageColor).toEqual(PAGE_DEFAULT_BACKGROUNDS[state.theme])
      expect(pixel(160)[3]).toBe(0)
    }
  })

  test('a direct slide view of a reloaded light deck uses the host theme', async () => {
    const { editor, state, draw, pixel } = setup()
    const bytes = await exportFigFile(deck('light').graph)
    const graph = await parseFigFile(bytes.slice().buffer, { populate: 'all' })
    const [page] = graph.getPages()
    const [, target] = slideRows(graph, page.id).flat()
    const saved = getPageColor(page)
    expect(saved.r).toBeCloseTo(PAGE_DEFAULT_BACKGROUNDS.light.r)
    state.theme = 'dark'
    editor.replaceGraph(graph)
    state.focusedSlideId = target.id
    draw('scene')
    expect(pixel(160)).toEqual(dark)
    expect(pixel(250)).toEqual(paper)
    expect(state.pageColor).toEqual(saved)
    expect(getPageColor(page)).toEqual(saved)
  })

  test('an export drawing never paints the themed workspace', () => {
    const { editor, state, renderer, draw, pixel } = setup()
    const { graph, page } = deck('light')
    editor.replaceGraph(graph)
    state.theme = 'dark'
    draw()
    expect(pixel(160)).toEqual(dark)
    const canvas = renderer.surface.getCanvas()
    canvas.clear(ck.TRANSPARENT)
    renderer.renderSceneToCanvas(canvas, graph, page.id)
    expect(pixel(160)).toEqual([0, 0, 0, 0])
    expect(pixel(70)).toEqual(paper)
  })

  test('design pages and boards keep their page paints on theme changes and graph replacements', () => {
    const { editor, state, draw, pixel } = setup()
    editor.replaceGraph(deck('light').graph)
    state.theme = 'dark'
    draw('scene')
    expect(pixel(160)).toEqual(dark)
    for (const kind of ['design', 'board'] as const) {
      editor.replaceGraph(createDocumentGraph(kind, 'light'))
      state.pageColor = { r: 0, g: 0, b: 1, a: 1 }
      for (const theme of ['dark', 'light'] as const) {
        state.theme = theme
        expect(resolveCanvasPageColor(state)).toBe(state.pageColor)
        draw('scene')
        expect(pixel(157)).toEqual([0, 0, 255, 255])
      }
    }
  })

  test('a deck without a host theme defaults to the light workspace', () => {
    expect(
      resolveCanvasPageColor({ documentKind: 'slides', pageColor: PAGE_DEFAULT_BACKGROUNDS.dark })
    ).toEqual(PAGE_DEFAULT_BACKGROUNDS.light)
  })
})
