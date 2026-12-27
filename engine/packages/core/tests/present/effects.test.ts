import { describe, expect, test } from 'bun:test'

import { createDocumentGraph } from '@open-pencil/core'
import type { SkiaRenderer } from '@open-pencil/core/canvas'
import { colorToFill } from '@open-pencil/scene-graph/color'
import {
  createSlide,
  defaultLayerAnimation,
  defaultSlideTransition,
  LAYER_ANIMATION_STYLES,
  slideRows,
  SLIDE_TRANSITION_STYLES,
  transitionFrames,
  type SlideTransitionStyle
} from '@open-pencil/scene-graph/slides'
import { easingPreset } from '@open-pencil/scene-graph/variables'
import { expectDefined } from '@open-pencil/test-support/assert'

import { withOffscreenRenderer } from '#core/canvas'
import { getCanvasKit } from '#core/canvaskit'
import { readSurfacePixels } from '#core/io/formats/raster/surface'
import { createSlidePlayer, drawPresentation } from '#core/present'

function pair() {
  const graph = createDocumentGraph('slides', 'light')
  const [from] = slideRows(graph, graph.getPages()[0].id).flat()
  const to = createSlide(graph, expectDefined(from.parentId))
  graph.updateNode(from.id, { fills: [colorToFill('#ff0000')] })
  graph.updateNode(to.id, { fills: [colorToFill('#00ff00')] })
  function start(style: SlideTransitionStyle) {
    graph.updateNode(from.id, {
      slide: {
        skipped: false,
        notes: '',
        transition: {
          ...defaultSlideTransition(),
          style,
          duration: 1,
          easing: easingPreset('LINEAR')
        }
      }
    })
    const player = createSlidePlayer(graph, [from.id, to.id])
    player.next(0)
    return player
  }
  return { graph, from, to, start }
}
async function render(
  width: number,
  height: number,
  run: (renderer: SkiaRenderer, read: () => Uint8Array) => void
) {
  const ck = await getCanvasKit()
  await withOffscreenRenderer(ck, async (renderer) => {
    renderer.replaceSurface(expectDefined(ck.MakeSurface(width, height)))
    renderer.viewportWidth = width
    renderer.viewportHeight = height
    renderer.dpr = 1
    run(
      renderer,
      () => expectDefined(readSurfacePixels(ck, renderer.surface, width, height, 'srgb')).data
    )
  })
}
function coverage(data: Uint8Array) {
  let minimum = 255,
    red = 0,
    green = 0
  for (let i = 0; i < data.length; i += 4) {
    minimum = Math.min(minimum, data[i] + data[i + 1])
    red += data[i]
    green += data[i + 1]
  }
  return { minimum, red, green }
}

describe('projected transition frames', () => {
  test('every slide effect moves between opaque pages with no gaps, even at fractional offsets', async () => {
    const { graph, start } = pair()
    await render(320, 180, (renderer, read) => {
      for (const style of SLIDE_TRANSITION_STYLES) {
        const player = start(style)
        let previous = 0
        for (const progress of [0.113, 0.381, 0.677, 0.899]) {
          drawPresentation(renderer, graph, player.sceneAt(progress))
          const sample = coverage(read())
          // Slide effects intentionally darken the underneath page up to 50%.
          expect(sample.minimum, style).toBeGreaterThanOrEqual(
            style.startsWith('SLIDE_') ? 125 : 253
          )
          expect(sample.green, style).toBeGreaterThanOrEqual(previous)
          if (style !== 'NONE') expect(sample.red, style).toBeGreaterThan(0)
          expect(sample.green, style).toBeGreaterThan(0)
          previous = sample.green
        }
      }
    })
  })
  test('a moving slide stays inside its letterbox even on a high-density screen', async () => {
    const { graph, start } = pair()
    const player = start('PUSH_FROM_RIGHT')
    await render(480, 180, (renderer, read) => {
      renderer.dpr = 2
      renderer.viewportWidth = 240
      renderer.viewportHeight = 90
      drawPresentation(renderer, graph, player.sceneAt(0.393))
      const data = read()
      const row = data.slice(90 * 480 * 4, 91 * 480 * 4)
      expect(coverage(row.slice(0, 80 * 4)).red).toBe(0)
      expect(coverage(row.slice(400 * 4)).green).toBe(0)
      expect(coverage(row.slice(80 * 4, 400 * 4)).minimum).toBe(255)
    })
  })
  test('a spring overshoot cannot push both slides off the screen', () => {
    for (const style of SLIDE_TRANSITION_STYLES.filter((name) => name.startsWith('PUSH_'))) {
      expect(transitionFrames(style, 1.08)).toEqual(transitionFrames(style, 1))
      expect(transitionFrames(style, -0.02)).toEqual(transitionFrames(style, 0))
    }
  })
  test('all entrances and exits produce monotonic coverage with linear timing', async () => {
    const { graph, from } = pair()
    const layer = graph.createNode('RECTANGLE', from.id, {
      x: 720,
      y: 390,
      width: 480,
      height: 300,
      fills: [colorToFill('#00ff00')]
    })
    await render(320, 180, (renderer, read) => {
      for (const style of LAYER_ANIMATION_STYLES)
        for (const phase of ['IN', 'OUT'] as const) {
          graph.updateNode(layer.id, {
            animation: {
              ...defaultLayerAnimation(0),
              phase,
              style,
              duration: 1,
              easing: easingPreset('LINEAR')
            }
          })
          const player = createSlidePlayer(graph, [from.id])
          player.next(0)
          const values = [0, 0.18, 0.5, 0.75, 1].map((time) => {
            drawPresentation(renderer, graph, player.sceneAt(time))
            return coverage(read()).green
          })
          if (phase === 'OUT') values.reverse()
          expect(values[0], style + phase).toBe(0)
          for (let i = 1; i < values.length; i++)
            expect(values[i], style + phase).toBeGreaterThan(values[i - 1])
        }
    })
  })
  test('large smart transitions only override layers that change', () => {
    const { graph, from, to, start } = pair()
    for (let i = 0; i < 1200; i++) {
      const values = {
        name: 'Item ' + i,
        width: 24,
        height: 22,
        x: (i % 40) * 40,
        y: Math.floor(i / 40) * 30,
        fills: [colorToFill('#0088cc')]
      }
      graph.createNode('RECTANGLE', from.id, values)
      graph.createNode('RECTANGLE', to.id, { ...values, x: values.x + (i % 20 === 0 ? 80 : 0) })
    }
    const player = start('SMART_ANIMATE')
    for (const at of [0.02, 0.31, 0.52, 0.71, 0.99]) {
      const scene = player.sceneAt(at)
      expect(scene.motion?.size).toBe(61)
      expect(scene.layers.size).toBe(0)
    }
  })
})
