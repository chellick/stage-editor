import { expect, test } from 'bun:test'

import { strToU8 } from 'fflate'

import { expectDefined } from '@open-pencil/test-support/assert'

import { outline } from '#core/io/formats/pptx/import/geometry'
import { DRAWING, xml } from '#core/io/formats/pptx/opc'

function shape(kind: string, adjust: Record<string, number> = {}, width = 320, height = 100) {
  const values = Object.entries(adjust)
    .map(([name, value]) => '<a:gd name="' + name + '" fmla="val ' + value + '"/>')
    .join('')
  const source = xml(
    strToU8(
      '<a:spPr xmlns:a="' +
        DRAWING +
        '"><a:prstGeom prst="' +
        kind +
        '"><a:avLst>' +
        values +
        '</a:avLst></a:prstGeom></a:spPr>'
    )
  )
  return expectDefined(outline(source, kind, width, height))
}

test('arrows and chevrons use the short edge with independent adjustable shafts', () => {
  const arrow = shape('rightArrow', { adj1: 70000, adj2: 80000 })
  expect(arrow.vertices[0].x).toBeCloseTo(240)
  expect(arrow.vertices[0].y).toBeCloseTo(15)
  expect(arrow.vertices[2]).toEqual({ x: 320, y: 50 })
  expect(shape('chevron').vertices[5]).toEqual({ x: 50, y: 50 })
  expect(shape('homePlate').vertices).toHaveLength(5)
  expect(shape('upArrow', {}, 100, 320).vertices[2]).toEqual({ x: 50, y: 0 })
  expect(shape('leftRightArrow', { adj1: 45000, adj2: 120000 }).vertices).toHaveLength(10)
})

test('donut is a compound cubic outline with a true hole', () => {
  const shapeData = shape('donut', { adj: 25000 }, 100, 120)
  const { vertices, segments, regions } = shapeData
  expect(vertices).toHaveLength(8)
  expect(vertices[0]).toEqual({ x: 50, y: 0 })
  expect(vertices[4].x).toBeCloseTo(50)
  expect(vertices[4].y).toBeCloseTo(25)
  expect(segments[0].tangentStart.x).toBeCloseTo(27.6142)
  expect(regions[0].windingRule).toBe('EVENODD')
  expect(regions[0].loops).toEqual([
    [0, 1, 2, 3],
    [4, 5, 6, 7]
  ])
})

test('supported preset contours remain editable within their original bounding boxes', () => {
  for (const [kind, count] of Object.entries({
    octagon: 8,
    hexagon: 6,
    star5: 10,
    star8: 16,
    star32: 64,
    flowChartDecision: 4,
    flowChartOffpageConnector: 5,
    heart: 4,
    plus: 12,
    frame: 8
  })) {
    const path = shape(kind)
    expect(path.vertices).toHaveLength(count)
    expect(path.vertices.every(({ x, y }) => x >= 0 && x <= 320 && y >= 0 && y <= 100)).toBe(true)
    expect(path.segments).toHaveLength(count)
  }
  expect(outline(null, 'star1500000', 320, 100)).toBeUndefined()
  expect(outline(null, 'star5', 0, 100)).toBeUndefined()
})

test('custom arcs close exactly and preserve their direction at a different aspect ratio', () => {
  function shapeWithArc(sweep: number) {
    const source = xml(
      strToU8(
        '<a:spPr xmlns:a="' +
          DRAWING +
          '"><a:custGeom><a:pathLst><a:path w="100" h="100"><a:moveTo><a:pt x="100" y="50"/></a:moveTo><a:arcTo wR="50" hR="50" stAng="0" swAng="' +
          sweep +
          '"/><a:close/></a:path></a:pathLst></a:custGeom></a:spPr>'
      )
    )
    return expectDefined(outline(source, '', 200, 100))
  }
  const positive = shapeWithArc(21600000)
  expect(positive.vertices).toHaveLength(4)
  expect(positive.vertices[1].y).toBeCloseTo(100)
  expect(positive.segments[0].tangentStart.y).toBeCloseTo(27.6142)
  const reverse = shapeWithArc(-21600000)
  expect(reverse.vertices[1].y).toBeCloseTo(0)
  expect(reverse.segments[2].tangentStart.y).toBeCloseTo(27.6142)
})
