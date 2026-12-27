import { expect, test } from 'bun:test'

import { strToU8 } from 'fflate'

import { drawingColor } from '#core/io/formats/pptx/import/drawing-color'
import { DRAWING, xml } from '#core/io/formats/pptx/opc'

function parsed(body: string, token = 'FF0000') {
  return drawingColor(xml(strToU8('<a:' + body.replace(' ', ' xmlns:a="' + DRAWING + '" '))), token)
}

test('Office transforms use HSL lightness, hue angles in 60,000ths of a degree and ordered alpha', () => {
  const lighter = parsed(
    'schemeClr val="accent1"><a:lumMod val="50000"/><a:lumOff val="50000"/><a:alpha val="40000"/><a:alphaMod val="50000"/><a:alphaOff val="10000"/></a:schemeClr>'
  )
  expect(lighter.r).toBeCloseTo(1)
  expect(lighter.g).toBeCloseTo(0.5)
  expect(lighter.b).toBeCloseTo(0.5)
  expect(lighter.a).toBeCloseTo(0.3)
  const rotated = parsed(
    'hslClr hue="7200000" sat="100000" lum="50000"><a:hueOff val="7200000"/></a:hslClr>'
  )
  expect(rotated.b).toBeCloseTo(1)
  expect(rotated.g).toBeCloseTo(0)
  expect(parsed('prstClr val="dkBlue"/>').b).toBeCloseTo(139 / 255)
  expect(parsed('scrgbClr r="50000" g="50000" b="50000"/>').g).toBeCloseTo(0.735)
})
