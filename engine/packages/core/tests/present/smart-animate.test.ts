import { describe, expect, test } from 'bun:test'

import { createDocumentGraph } from '@open-pencil/core'
import type { SceneNode } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import {
  createSlide,
  defaultLayerAnimation,
  defaultSlideTransition,
  slideRows,
  type SlideTransition
} from '@open-pencil/scene-graph/slides'
import { easingPreset } from '@open-pencil/scene-graph/variables'
import { expectDefined } from '@open-pencil/test-support/assert'

import { withOffscreenRenderer } from '#core/canvas'
import { getCanvasKit } from '#core/canvaskit'
import { readSurfacePixels } from '#core/io/formats/raster/surface'
import { createSlidePlayer, createTransitionPreview, drawPresentation } from '#core/present'

function setup(patch: Partial<SlideTransition> = {}) {
  const graph = createDocumentGraph('slides', 'light')
  const [from] = slideRows(graph, graph.getPages()[0].id).flat()
  const to = createSlide(graph, expectDefined(from.parentId))
  const transition: SlideTransition = {
    ...defaultSlideTransition(),
    style: 'SMART_ANIMATE',
    easing: easingPreset('LINEAR'),
    duration: 1,
    ...patch
  }
  graph.updateNode(from.id, { slide: { skipped: false, notes: '', transition } })
  const player = () => createSlidePlayer(graph, [from.id, to.id])
  const layer = (parent: SceneNode, name: string, x: number) =>
    graph.createNode('RECTANGLE', parent.id, {
      name,
      x,
      y: 400,
      width: 240,
      height: 280,
      fills: [colorToFill('#ff0000')]
    })
  return { graph, from, to, player, layer }
}

describe('matching layers during Smart Animate', () => {
  test('nested names are local, repeated names pair once, and motion never changes the graph', () => {
    const { graph, from, to, layer, player } = setup()
    const oldGroup = graph.createNode('FRAME', from.id, { name: 'Card', x: 200 })
    const newGroup = graph.createNode('FRAME', to.id, { name: 'Card', x: 400 })
    layer(oldGroup, 'Dot', 0)
    layer(oldGroup, 'Dot', 50)
    const a = layer(newGroup, 'Dot', 100)
    const b = layer(newGroup, 'Dot', 250)
    layer(from, 'Dot', 500)
    const c = layer(to, 'Dot', 900)
    const show = player()
    show.next(0)
    const scene = show.sceneAt(0.5)
    expect(scene.slides.map((s) => s.id)).toEqual([to.id])
    expect(scene.motion?.get(newGroup.id)?.fields.x).toBeCloseTo(300)
    expect(scene.motion?.get(a.id)?.fields.x).toBeCloseTo(50)
    expect(scene.motion?.get(b.id)?.fields.x).toBeCloseTo(150)
    expect(scene.motion?.get(c.id)?.fields.x).toBeCloseTo(700)
    show.previous(0.6)
    expect(show.moving(0.7)).toBeFalse()
    expect([a.x, b.x, c.x]).toEqual([100, 250, 900])
    expect(newGroup.childIds).toEqual([a.id, b.id])
  })
  test('changes of text crossfade in place and unpaired siblings keep their stacking order', () => {
    const { graph, from, to, layer, player } = setup()
    const removed = layer(from, 'Leaves', 0)
    const prior = graph.createNode('TEXT', from.id, { name: 'Title', text: 'Before', x: 200 })
    const after = graph.createNode('TEXT', to.id, { name: 'Title', text: 'After', x: 400 })
    const added = layer(to, 'Arrives', 400)
    const show = player()
    show.next(0)
    const scene = show.sceneAt(0.25)
    expect(scene.motion?.get(to.id)?.fields.childIds).toEqual([
      removed.id,
      prior.id,
      after.id,
      added.id
    ])
    expect(scene.layers.get(removed.id)?.opacity).toBeCloseTo(0.75)
    expect(scene.layers.get(added.id)?.opacity).toBeCloseTo(0.25)
    expect(scene.layers.get(prior.id)?.opacity).toBeCloseTo(0.75)
    expect(scene.layers.get(after.id)?.opacity).toBeCloseTo(0.25)
    expect(scene.motion?.get(after.id)?.fields.x).toBeCloseTo(250)
    expect(to.childIds).toEqual([after.id, added.id])
  })
  test('angles take the shortest path and paints, corners and opacity progress together', () => {
    const { graph, from, to, layer, player } = setup()
    const a = layer(from, 'Dot', 200)
    const b = layer(to, 'Dot', 400)
    graph.updateNode(a.id, { rotation: 170, opacity: 0.25 })
    graph.updateNode(b.id, { rotation: -170, cornerRadius: 60, fills: [colorToFill('#0000ff')] })
    const show = player()
    show.next(0)
    const fields = expectDefined(show.sceneAt(0.5).motion?.get(b.id)?.fields)
    expect(fields.rotation).toBeCloseTo(180)
    expect(fields.cornerRadius).toBeCloseTo(30)
    expect(fields.opacity).toBeCloseTo(0.625)
    expect(fields.fills?.[0].color.r).toBeCloseTo(0.5)
    expect(fields.fills?.[0].color.b).toBeCloseTo(0.5)
  })
  test('a step still waiting on an automatic advance cannot appear through its namesake', () => {
    const { graph, from, to, layer, player } = setup({ timing: { type: 'AFTER_DELAY', delay: 2 } })
    const hidden = layer(from, 'Mark', 100)
    graph.updateNode(hidden.id, { animation: defaultLayerAnimation(0) })
    const visible = layer(to, 'Mark', 500)
    const show = player()
    show.start(0)
    expect(show.tick(2)).toBeTrue()
    const scene = show.sceneAt(2.5)
    expect(scene.layers.get(hidden.id)?.opacity).toBe(0)
    expect(scene.layers.get(visible.id)?.opacity).toBeCloseTo(0.5)
    expect(scene.motion?.get(to.id)?.fields.childIds).toEqual([visible.id])
  })
  test('a preview skips hidden slides, counts visible pairs and can scrub in either direction', () => {
    const { graph, from, to, layer } = setup()
    graph.updateNode(to.id, { slide: { skipped: true, notes: '', transition: null } })
    const last = createSlide(graph, expectDefined(from.parentId))
    const old = layer(from, 'Moving', 0)
    graph.updateNode(old.id, { animation: defaultLayerAnimation(0) })
    const dest = layer(last, 'Moving', 800)
    const preview = expectDefined(createTransitionPreview(graph, from.id))
    expect(preview.targetId).toBe(last.id)
    expect(preview.matched).toBe(1)
    expect(preview.sceneAt(0.75).motion?.get(dest.id)?.fields.x).toBeCloseTo(600)
    expect(preview.sceneAt(0.25).motion?.get(dest.id)?.fields.x).toBeCloseTo(200)
    expect(createTransitionPreview(graph, last.id)).toBeNull()
  })
  test('unlike slide sizes use a fitted dissolve', () => {
    const { graph, to, player } = setup()
    graph.updateNode(to.id, { width: 1080 })
    const show = player()
    show.next(0)
    const scene = show.sceneAt(0.5)
    expect(scene.slides).toHaveLength(2)
    expect(scene.slides[1].frame.opacity).toBeCloseTo(0.5)
  })
  test('CanvasKit draws the moving layer once at its midpoint, with no stationary ghost', async () => {
    const { graph, from, to, layer, player } = setup()
    layer(from, 'Badge', 160)
    const dest = layer(to, 'Badge', 1440)
    graph.updateNode(dest.id, { y: 300, width: 400, height: 480, fills: [colorToFill('#0000ff')] })
    const show = player()
    show.next(0)
    const ck = await getCanvasKit()
    const pixels = await withOffscreenRenderer(ck, async (renderer) => {
      renderer.replaceSurface(expectDefined(ck.MakeSurface(480, 270)))
      renderer.viewportWidth = 480
      renderer.viewportHeight = 270
      renderer.dpr = 1
      drawPresentation(renderer, graph, show.sceneAt(0.5))
      return readSurfacePixels(ck, renderer.surface, 480, 270, 'srgb')
    })
    const { data } = expectDefined(pixels)
    function sample(x: number) {
      const start = (135 * 480 + x) * 4
      return Array.from(data.subarray(start, start + 3))
    }
    expect(sample(70)).toEqual([255, 255, 255])
    expect(sample(410)).toEqual([255, 255, 255])
    const [red, green, blue] = sample(240)
    expect(red).toBeCloseTo(128, -1)
    expect(green).toBeLessThan(3)
    expect(blue).toBeCloseTo(128, -1)
  })
})
