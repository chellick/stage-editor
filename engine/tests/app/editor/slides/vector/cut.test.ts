import { describe, test, expect } from 'bun:test'

import { parseSVGPath } from '@open-pencil/scene-graph/parse-path'
import { validateVectorNetwork } from '@open-pencil/scene-graph/vector-network'
import { expectDefined } from '@open-pencil/test-support/assert'

import { cutPath } from '@/app/editor/slides/vector/cut'

describe('Separate editable curves', () => {
  test('keeps Bézier controls on both sides and does not erase unrelated regions', () => {
    const net = parseSVGPath('M0 0C0 100 120 100 120 0L120 180H0Z M140 0h80v120H140Z')
    const original = structuredClone(net)
    const cut = expectDefined(cutPath(net, [1], []))
    expect(cut.regions[0].loops).toEqual([[4, 5, 6, 7]])
    expect(cut.segments[0].end).not.toBe(cut.segments[1].start)
    expect(cut.segments[0].tangentEnd).toEqual({ x: 0, y: 100 })
    expect(validateVectorNetwork(cut)).toEqual([])
    expect(net).toEqual(original)
  })
  test('cutting a selected segment divides the exact cubic at half its parameter', () => {
    const net = parseSVGPath('M0 0C0 100 120 100 120 0')
    expect(cutPath(net, [0], [])).toBeNull()
    const cut = expectDefined(cutPath(net, [0, 1], [0]))
    expect(cut.vertices).toHaveLength(4)
    expect(cut.vertices[2]).toMatchObject({ x: 60, y: 75 })
    expect(cut.vertices[3]).toMatchObject({ x: 60, y: 75 })
    expect(cut.segments[0].tangentStart).toEqual({ x: 0, y: 50 })
    expect(cut.segments[0].tangentEnd).toEqual({ x: -30, y: 0 })
    expect(cut.segments[1].tangentStart).toEqual({ x: 30, y: 0 })
    expect(cut.segments[1].tangentEnd).toEqual({ x: 0, y: 50 })
    expect(validateVectorNetwork(cut)).toEqual([])
  })
})
