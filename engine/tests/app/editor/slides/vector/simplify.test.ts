import { describe, expect, test } from 'bun:test'

import { splitSegmentAt } from '@open-pencil/core/vector'
import { parseSVGPath } from '@open-pencil/scene-graph/parse-path'
import { validateVectorNetwork } from '@open-pencil/scene-graph/vector-network'

import { simplifyVector } from '@/app/editor/slides/vector/simplify'

describe('Simplify vector', () => {
  test('reassembles an exact cubic subdivision', () => {
    const arc = parseSVGPath('M0 0 C0 120 240 120 240 0')
    const divided = splitSegmentAt(arc, 0, 0.25).network
    const { network, error } = simplifyVector(divided, 0.000001)
    expect(error).toBeLessThan(0.000001)
    expect(network.segments).toEqual(arc.segments)
  })
  test('a change above tolerance never silently removes an anchor', () => {
    const source = parseSVGPath('M0 0L50 2L100 0')
    expect(simplifyVector(source, 1.99).removed).toBe(0)
    expect(simplifyVector(source, 2).removed).toBe(1)
    expect(simplifyVector(source, 2).error).toBe(2)
  })
  test('selected points are an exclusive scope, holes survive, paint and topology remain valid', () => {
    const net = parseSVGPath('M0 0 H10H20H80V80H0Z M15 15H20H30H65V65H15Z', 'EVENODD')
    net.regions[0].fillStyleId = '0:99'
    const selected = simplifyVector(net, 0, new Set([1]))
    expect(selected.removed).toBe(1)
    expect(selected.network.vertices).toHaveLength(11)
    const { network, error } = simplifyVector(net, 0)
    expect(network.vertices).toHaveLength(8)
    expect(network.regions[0].loops.map((loop) => loop.length)).toEqual([4, 4])
    expect(network.regions[0].fillStyleId).toBe('0:99')
    expect(validateVectorNetwork(network)).toEqual([])
    expect(error).toBe(0)
  })
  test('protects corners with radii and branches', () => {
    const net = parseSVGPath('M0 0 H10H20H80V80H0Z')
    net.vertices[1].cornerRadius = 2
    net.segments.push({
      start: 2,
      end: 4,
      tangentStart: { x: 0, y: 0 },
      tangentEnd: { x: 0, y: 0 }
    })
    expect(simplifyVector(net, 0).removed).toBe(0)
  })
})
