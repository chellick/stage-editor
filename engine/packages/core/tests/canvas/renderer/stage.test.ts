import { expect, spyOn, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { expectDefined } from '@open-pencil/test-support/assert'

import { SkiaRenderer } from '#core/canvas'
import { RenderChunkIndex } from '#core/canvas/renderer/chunks'
import { getCanvasKit } from '#core/canvaskit'
import { readSurfacePixels } from '#core/io/formats/raster/surface'

test('a large deck draws the staged slide in place and leaves other slides out of the first frame', async () => {
  const graph = new SceneGraph()
  graph.documentKind = 'slides'
  const page = graph.getPages()[0]
  const grid = graph.createNode('SLIDE_GRID', page.id, { x: 200, y: 120 })
  const row = graph.createNode('SLIDE_ROW', grid.id, { x: 25, y: 40 })
  const slides = Array.from({ length: 16 }, (_, i) => {
    const slide = graph.createNode('SLIDE', row.id, {
      x: 100 * i,
      width: 80,
      height: 80,
      fills: [colorToFill(i === 15 ? '#00ff00' : '#ff0000')],
      clipsContent: true
    })
    for (let n = 0; n < 40; n++)
      graph.createNode('RECTANGLE', slide.id, { x: n, width: 1, height: 5 })
    return slide
  })
  const ck = await getCanvasKit()
  const renderer = new SkiaRenderer(ck, expectDefined(ck.MakeSurface(80, 80), 'surface'))
  const tiles = spyOn(renderer.tiledScene, 'renderFrame')
  try {
    renderer.pageId = page.id
    renderer.stagedSlideId = slides[15].id
    renderer.viewportWidth = renderer.viewportHeight = 80
    renderer.panX = -1725
    renderer.panY = -160
    renderer.zoom = 1
    renderer.render(graph, new Set(), {}, 1, 'scene')
    expect(tiles).not.toHaveBeenCalled()
    const pixels = expectDefined(readSurfacePixels(ck, renderer.surface, 80, 80, 'srgb'), 'pixels')
    expect(Array.from(pixels.data.subarray(12960, 12964))).toEqual([0, 255, 0, 255])
    expect(renderer.drawCounts.nodes).toBe(41)
    const { index, stats } = RenderChunkIndex.build(graph, page.id)
    expect(stats.chunksBuilt).toBeLessThanOrEqual(18)
    index.dispose()
  } finally {
    tiles.mockRestore()
    renderer.destroy()
  }
})
