import { expect, test } from 'bun:test'

import { createDocumentGraph } from '@open-pencil/core'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { slideRows, withMediaAppearance } from '@open-pencil/scene-graph/slides'

import { movingPaint } from '@/app/editor/slides/offline/appearance'
import { toneCurves } from '@/app/editor/slides/offline/tones'

test('rotated and rounded ancestor clips, alpha, tint and blur follow HTML playback', () => {
  const graph = createDocumentGraph('slides', 'light')
  const [slide] = slideRows(graph, graph.getPages()[0].id).flat()
  const frame = graph.createNode('FRAME', slide.id, {
    x: 200,
    y: 90,
    width: 200,
    height: 100,
    clipsContent: true,
    cornerRadius: 20,
    rotation: 16
  })
  const hash = 'f'.repeat(40)
  const appearance = { hash, blur: 10, overlay: { r: 1, g: 0, b: 0, a: 0.5 } }
  const node = graph.createNode('RECTANGLE', frame.id, {
    width: 500,
    height: 300,
    x: -120,
    y: -120,
    rotation: 8,
    fills: [
      {
        ...colorToFill('#122334'),
        type: 'VIDEO',
        videoHash: hash,
        opacity: 0.8,
        imageRotation: 90,
        filters: { contrast: 0.36 }
      }
    ],
    pluginData: withMediaAppearance(frame, appearance)
  })
  const style = movingPaint(graph, node, hash, 0.5)
  expect(style.opacity).toBeCloseTo(0.4)
  expect(style.turn).toBe(90)
  expect(style.window).toStartWith('polygon(')
  expect(style.window?.split(',').length).toBeGreaterThan(20)
  expect(style.filter).toContain('blur(')
  expect(style.filter).toContain('contrast(')
  expect(style.tint?.toLowerCase()).toBe('#ff000080')
  graph.updateNode(node.id, { x: 1200 })
  expect(movingPaint(graph, node, hash, 1).window).toBe('inset(100%)')
  expect(movingPaint(graph, node, 'mismatch', 1).tint).toBeUndefined()
})

test('three bounded SVG tone tables preserve neutral exposure and opposite temperature directions', () => {
  expect(toneCurves({})).toBeUndefined()
  const tables = (temperature: number) =>
    toneCurves({ temperature })?.map((channel) => channel.split(' ').map(Number)) ?? []
  const hot = tables(1),
    cold = tables(-1)
  for (const row of [...hot, ...cold]) {
    expect(row.length).toBe(33)
    expect(row.every((x) => Number.isFinite(x) && x >= 0 && x <= 1)).toBe(true)
  }
  expect(hot[0][16]).toBeGreaterThan(hot[2][16])
  expect(cold[0][16]).toBeLessThan(cold[2][16])
  const values = toneCurves({ shadows: 0.5, highlights: -0.5 })?.[0].split(' ').map(Number) ?? []
  expect(values[4]).toBeGreaterThan(0.125)
  expect(values[16]).toBeCloseTo(0.5)
  expect(values[28]).toBeLessThan(0.875)
})
