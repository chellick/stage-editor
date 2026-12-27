import { describe, expect, test } from 'bun:test'

import type { StrokeJoin, VectorNetwork } from '@open-pencil/scene-graph'
import { computeAccurateBounds as box } from '@open-pencil/scene-graph/geometry'
import { parseSVGPath } from '@open-pencil/scene-graph/parse-path'
import { validateVectorNetwork } from '@open-pencil/scene-graph/vector-network'

import { offsetVector, contourPreview } from '#core/canvas/vector-tools/offset'
import { splitVectorNetwork, hasSeparatePaths } from '#core/canvas/vector-tools/split'
import { getCanvasKit } from '#core/canvaskit'

const ck = await getCanvasKit()
const rectangle = 'M0 0 H120 V80 H0Z'
const ring = rectangle + 'M30 30h60v20 H30Z'
const triangle = 'M20 0L40 150L0 150Z'
const arc = 'M0 0 C100 -80 50 80 150 0'
const compound = ring + 'M170 30h60v20 H170Z'
function raw(data: string, distance: number, join: StrokeJoin = 'MITER', miterLimit = 4) {
  return offsetVector(ck, [{ data, closed: data.endsWith('Z'), windingRule: 'EVENODD' }], {
    distance,
    miterLimit,
    join
  })
}
function offset(data: string, distance: number, join: StrokeJoin = 'MITER', limit = 4) {
  const result = raw(data, distance, join, limit)
  if (result.status !== 'ok') throw new Error(result.status)
  expect(validateVectorNetwork(result.network)).toEqual([])
  return result.network
}
const hasCurves = (network: VectorNetwork) =>
  network.segments.some((s) =>
    Boolean(s.tangentStart.x || s.tangentStart.y || s.tangentEnd.x || s.tangentEnd.y)
  )
function holes(net: VectorNetwork) {
  return splitVectorNetwork(ck, net, false)
    .map(box)
    .sort((a, b) => a.width - b.width)
}
describe('Offset vector', () => {
  test('grows a solid while shrinking a cut-out and can close the hole', () => {
    expect(holes(offset(ring, 6))).toEqual([
      { x: 36, y: 36, width: 48, height: 8 },
      { x: -6, y: -6, width: 132, height: 92 }
    ])
    expect(holes(offset(ring, 12))).toEqual([{ x: -12, y: -12, width: 144, height: 104 }])
    expect(holes(offset(ring, -6))).toEqual([
      { x: 24, y: 24, width: 72, height: 32 },
      { x: 6, y: 6, width: 108, height: 68 }
    ])
    expect(raw(ring, -50).status).toBe('empty')
  })
  test('a narrow neck splits into separate islands after an inset', () => {
    const inner = offset('M0 0H50V18H100V0H150V50H100V32H50V50H0Z', -8)
    expect(
      splitVectorNetwork(ck, inner)
        .map(box)
        .sort((a, b) => a.x - b.x)
    ).toEqual([
      { x: 8, y: 8, width: 34, height: 34 },
      { x: 108, y: 8, width: 34, height: 34 }
    ])
  })
  test('honors miter limits and keeps distinct bevel and round results', () => {
    const sharp = offset(triangle, 12, 'MITER', 20)
    const clipped = offset(triangle, 12, 'MITER', 2)
    expect(box(sharp).y).toBeLessThan(-80)
    expect(box(clipped).y).toBeGreaterThan(-5)
    const rounded = offset(rectangle, 12, 'ROUND'),
      bevel = offset(rectangle, 12, 'BEVEL')
    expect(hasCurves(rounded)).toBe(true)
    expect(hasCurves(bevel)).toBe(false)
    expect(rounded.segments).toHaveLength(8)
    expect(bevel.segments).toHaveLength(8)
    expect(offset(rectangle, 12).segments).toHaveLength(4)
  })
  test('returns an open parallel, not a closed band', () => {
    const open = offset('M0 0H120V80', 12, 'ROUND')
    expect(contourPreview(open)).toEqual([
      {
        closed: false,
        windingRule: 'NONE',
        data: expect.stringMatching(/^M0 -12L120 -12C.*132 0L132 80$/)
      }
    ])
    expect(box(offset('M0 0H120V80', -12))).toEqual({ x: 0, y: 12, width: 108, height: 68 })
    for (const d of [12, -12]) {
      const curve = offset(arc, d)
      expect(curve.regions).toHaveLength(0)
      expect(hasCurves(curve)).toBe(true)
      const { x, y } = curve.vertices[0]
      expect(Math.hypot(x, y)).toBeCloseTo(12, 4)
      expect(Math.sign(y)).toBe(-Math.sign(d))
      expect(100 * x - 80 * y).toBeCloseTo(0, 3)
    }
  })
  test('rejects invalid numbers before Skia', () => {
    for (const n of [10000.1, -11000, Number.NaN, Infinity])
      expect(raw(rectangle, n)).toEqual({ status: 'invalid' })
    for (const n of [0.99, -1, 1001, Number.NaN])
      expect(raw(rectangle, 1, 'MITER', n)).toEqual({ status: 'invalid' })
  })
  test('nonzero and evenodd obey their distinct winding rules', () => {
    const result = offsetVector(ck, [{ data: ring, closed: true, windingRule: 'NONZERO' }], {
      distance: 6,
      join: 'MITER',
      miterLimit: 4
    })
    expect(result.status).toBe('ok')
    if (result.status === 'ok') expect(holes(result.network)).toHaveLength(1)
    expect(holes(offset(ring, 6))).toHaveLength(2)
  })
})

describe('Split vector', () => {
  test('keeps holes, native region styles and curve handles without mutating input', () => {
    const net = parseSVGPath(compound + 'M0 120 C100 40 50 200 150 120', 'EVENODD')
    net.regions[0].fillStyleId = '5:4'
    net.vertices[0].cornerRadius = 2
    const original = structuredClone(net)
    expect(hasSeparatePaths(net)).toBe(true)
    expect(hasSeparatePaths(parseSVGPath(rectangle))).toBe(false)
    const pieces = splitVectorNetwork(ck, net)
    expect(pieces.map((p) => p.segments.length)).toEqual([8, 4, 1])
    expect(pieces[0].vertices[0].cornerRadius).toBe(2)
    expect(pieces[0].regions[0].loops).toHaveLength(2)
    expect(pieces[1].regions[0].fillStyleId).toBe('5:4')
    expect(pieces[2].segments[0].tangentStart).toEqual({ x: 100, y: -80 })
    for (const p of pieces) expect(validateVectorNetwork(p)).toEqual([])
    pieces[2].segments[0].tangentStart.x = 5
    expect(splitVectorNetwork(ck, net, false)).toHaveLength(4)
    expect(net).toEqual(original)
  })
  test('nested islands become independent shapes with their own holes', () => {
    const net = parseSVGPath(ring + 'M40 34H80V46H40Z M44 38H76V42H44Z', 'EVENODD')
    const pieces = splitVectorNetwork(ck, net)
    expect(pieces.map((p) => p.regions[0].loops.length)).toEqual([2, 2])
    expect(box(pieces[1])).toEqual({ x: 40, y: 34, width: 40, height: 12 })
  })
})

test('batching many contours keeps all holes and one paint, combining only overlapping offsets', () => {
  const rows = Array.from(
    { length: 50 },
    (_, i) => 'M' + i * 80 + ' 0h60v60h-60Z M' + (i * 80 + 20) + ' 20h20v20h-20Z'
  ).join(' ')
  const outset = offset(rows, 4)
  expect(outset.regions).toHaveLength(1)
  expect(outset.regions[0].loops).toHaveLength(100)
  const parts = splitVectorNetwork(ck, outset)
  expect(parts).toHaveLength(50)
  expect(parts.every((part) => part.regions[0].loops.length === 2)).toBe(true)
  expect(box(outset)).toEqual({ x: -4, y: -4, width: 3988, height: 68 })
  const touching = offset(rows, 11)
  expect(touching.regions[0].loops).toHaveLength(1)
  expect(box(touching)).toEqual({ x: -11, y: -11, width: 4002, height: 82 })
})
