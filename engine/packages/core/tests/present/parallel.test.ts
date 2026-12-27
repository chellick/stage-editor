import { describe, expect, test } from 'bun:test'

import { strFromU8, unzipSync } from 'fflate'

import { createDocumentGraph } from '@open-pencil/core'
import { renderNodesToPPTX } from '@open-pencil/core/io'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { createSlidePlayer } from '@open-pencil/core/present'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import type { SceneGraph } from '@open-pencil/scene-graph'
import {
  defaultLayerAnimation,
  slideRows,
  timedBuild,
  type LayerAnimation
} from '@open-pencil/scene-graph/slides'
import { easingPreset } from '@open-pencil/scene-graph/variables'
import { expectDefined } from '@open-pencil/test-support/assert'

import { readPPTXDocument } from '#core/io/formats/pptx/import'

function first(graph: SceneGraph) {
  return slideRows(graph, graph.getPages()[0].id).flat()[0]
}
function fixture() {
  const graph = createDocumentGraph('slides', 'light')
  const slide = first(graph)
  function shape(
    order: number,
    style: LayerAnimation['style'],
    trigger: LayerAnimation['trigger'],
    duration: number,
    delay: number
  ) {
    return graph.createNode('RECTANGLE', slide.id, {
      name: 'Build ' + order,
      x: order * 130,
      y: 60,
      width: 90,
      height: 45,
      fills: [{ type: 'SOLID', color: { r: 1, g: 0, b: 0, a: 1 }, opacity: 1, visible: true }],
      animation: {
        ...defaultLayerAnimation(order),
        style,
        trigger,
        duration,
        delay,
        easing: easingPreset('LINEAR')
      }
    })
  }
  const long = shape(0, 'ZOOM', 'ON_CLICK', 2, 0.2)
  const short = shape(1, 'SPIN', 'WITH_PREVIOUS', 0.5, 0.25)
  const last = shape(2, 'SLIDE_FROM_TOP', 'AFTER_PREVIOUS', 0.35, 0.15)
  const next = shape(3, 'FADE', 'ON_CLICK', 1, 0)
  return { graph, slide, long, short, last, next }
}
function verify(graph: SceneGraph) {
  const steps = timedBuild(graph, first(graph).id)
  expect(steps).toHaveLength(2)
  const [a, b, c] = steps[0].layers
  expect(a.step.animation.style).toBe('ZOOM')
  expect(b.step.animation.style).toBe('SPIN')
  expect(c.step.animation.style).toBe('SLIDE_FROM_TOP')
  expect(b.step.animation.trigger).toBe('WITH_PREVIOUS')
  expect(a.start).toBeCloseTo(0.2)
  expect(b.start).toBeCloseTo(0.45)
  expect(c.start).toBeCloseTo(2.35)
  expect(steps[0].seconds).toBeCloseTo(2.7)
  expect(steps[1].seconds).toBeCloseTo(1)
}
describe('Parallel builds', () => {
  test('clicks, delays and longer siblings resolve in the same time base as the player', () => {
    const { graph, slide, long, short, last, next } = fixture()
    verify(graph)
    const player = createSlidePlayer(graph, [slide.id])
    player.start(0)
    player.next(1)
    const frame = (now: number, id: string) => player.sceneAt(now).layers.get(id)
    expect(frame(1.1, long.id)?.opacity).toBe(0)
    expect(frame(1.35, short.id)?.opacity).toBe(0)
    expect(frame(1.7, long.id)?.scale).toBeCloseTo(0.34)
    expect(frame(1.7, short.id)?.rotation).toBeCloseTo(-45)
    expect(frame(1.7, short.id)?.opacity).toBeCloseTo(0.5)
    expect(frame(3.2, last.id)?.opacity).toBe(0)
    expect(frame(3.7, last.id)?.opacity).toBeCloseTo(1)
    expect(frame(5, next.id)?.opacity).toBe(0)
    player.previous(6)
    expect(frame(6, long.id)?.opacity).toBe(0)
  })
  test('keeps timing and extended effects through deck save and subsequent edits', async () => {
    await initCodec()
    const { graph } = fixture()
    const reopen = async (value: SceneGraph) =>
      parseFigFile((await exportFigFile(value)).slice().buffer)
    const opened = await reopen(graph)
    verify(opened)
    const { id, step } = timedBuild(opened, first(opened).id)[0].layers[1]
    opened.updateNode(id, {
      animation: { ...step.animation, trigger: 'ON_CLICK', style: 'FADE', delay: 0 }
    })
    const changed = await reopen(opened)
    const steps = timedBuild(changed, first(changed).id)
    expect(steps).toHaveLength(3)
    expect(steps[1].layers[0].step.animation.style).toBe('FADE')
    expect(steps[1].layers[0].start).toBe(0)
  })
  test('writes grouped native PowerPoint effects with matching start times', async () => {
    const { graph, slide } = fixture()
    const data = expectDefined(
      await renderNodesToPPTX(graph, graph.getPages()[0].id, [slide.id]),
      'export'
    )
    const xml = strFromU8(unzipSync(data)['ppt/slides/slide1.xml'])
    expect(xml).toContain('nodeType="withEffect"')
    expect(xml).toContain('delay="450"')
    expect(xml).toContain('delay="2350"')
    expect(xml).toContain('<p:animScale')
    expect(xml).toContain('<p:animRot')
    expect(xml).toContain('<p:animMotion')
    verify(readPPTXDocument({ data }))
  })
})

test('static frames reuse the layer index and live edits refresh it', () => {
  const { graph, slide, long } = fixture()
  const player = createSlidePlayer(graph, [slide.id])
  player.start(0)
  expect(player.timelineTime(1)).toBeNull()
  graph.updateNode(long.id, {
    keyframeTracks: {
      opacity: {
        operation: 'SET',
        keyframes: [
          { time: 0, value: { type: 'FLOAT', value: 0.5 }, easing: easingPreset('LINEAR') }
        ]
      }
    }
  })
  expect(player.sceneAt(1).motion?.get(long.id)?.fields.opacity).toBe(0.5)
  graph.updateNode(long.id, { keyframeTracks: {} })
  expect(player.timelineTime(2)).toBeNull()
})
