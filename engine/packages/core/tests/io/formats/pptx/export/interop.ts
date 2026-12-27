import { createDocumentGraph } from '@open-pencil/core'
import type { Fill } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import {
  IDENTITY_GRADIENT_TRANSFORM,
  linearGradientTransform
} from '@open-pencil/scene-graph/gradient'
import {
  createSlide,
  defaultLayerAnimation,
  defaultSlideSettings,
  defaultSlideTransition,
  slideRows
} from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

export function interoperabilitySample() {
  const graph = createDocumentGraph('slides', 'light')
  const page = graph.getPages()[0]
  const [start] = slideRows(graph, page.id).flat()
  const finish = createSlide(graph, expectDefined(start.parentId))
  const gradient: Fill = {
    ...colorToFill('#2255ff'),
    type: 'GRADIENT_LINEAR',
    gradientTransform: linearGradientTransform({ x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 }),
    gradientStops: [
      { position: 0, color: colorToFill('#2255ff').color },
      { position: 0.5, color: { ...colorToFill('#13b896').color, a: 0.6 } },
      { position: 1, color: colorToFill('#f2b84b').color }
    ]
  }
  const radial: Fill = {
    ...gradient,
    type: 'GRADIENT_RADIAL',
    gradientTransform: IDENTITY_GRADIENT_TRANSFORM
  }
  const dim = { width: 1600, height: 900 }
  graph.updateNode(start.id, {
    ...dim,
    slide: {
      ...defaultSlideSettings(),
      notes: 'Notes are private',
      transition: { ...defaultSlideTransition(), style: 'SMART_ANIMATE', duration: 0.9 }
    }
  })
  graph.updateNode(finish.id, { ...dim, slide: { ...defaultSlideSettings(), notes: 'Final' } })
  const initial = defaultLayerAnimation(0)
  const body = {
    fontFamily: 'Arial',
    fontSize: 46,
    fontWeight: 700,
    width: 1200,
    height: 86,
    x: 96,
    y: 70,
    fills: [colorToFill('#191B28')]
  }
  for (const slide of [start, finish]) {
    const first = slide === start
    graph.createNode('TEXT', slide.id, {
      ...body,
      name: 'Title',
      text: first ? 'Presentation motion' : 'Gradient lab'
    })
    graph.createNode('RECTANGLE', slide.id, {
      x: first ? 100 : 680,
      y: 200,
      width: 800,
      height: 50,
      name: 'Rule',
      fills: [colorToFill('#473ddb')]
    })
  }
  const cases = [
    { style: 'FADE', trigger: 'AFTER_PREVIOUS', duration: 0.24, delay: 0.14 },
    { style: 'SLIDE_FROM_RIGHT', trigger: 'ON_CLICK', duration: 0.81, delay: 0.12 },
    { style: 'SPIN', trigger: 'WITH_PREVIOUS', duration: 0.38, delay: 0.06 },
    { style: 'ZOOM', trigger: 'AFTER_PREVIOUS', duration: 0.5, delay: 0.18 },
    { style: 'SLIDE_FROM_TOP', trigger: 'ON_CLICK', phase: 'OUT', duration: 0.66, delay: 0.21 }
  ] as const
  for (const [order, effect] of cases.entries()) {
    graph.createNode('RECTANGLE', start.id, {
      name: 'Box ' + String(order + 1),
      x: 100 + 282 * order,
      y: 320,
      width: 247,
      height: 180,
      fills: [colorToFill(['#cc3544', '#2255ff', '#13b896', '#9144aa', '#ff9b36'][order])],
      animation: { ...initial, ...effect, order }
    })
  }
  const frame = graph.createNode('FRAME', start.id, {
    name: 'Callout',
    x: 100,
    y: 560,
    width: 1040,
    height: 200,
    fills: [],
    animation: { ...initial, style: 'ZOOM', order: 5, duration: 0.5, delay: 0.1 }
  })
  graph.createNode('RECTANGLE', frame.id, {
    name: 'Callout chip',
    width: 1040,
    height: 200,
    cornerRadius: 24,
    fills: [colorToFill('#ecebfd')]
  })
  graph.createNode('TEXT', frame.id, {
    ...body,
    name: 'Callout label',
    x: 60,
    y: 58,
    width: 920,
    text: 'Keep grouped text editable'
  })
  graph.createNode('RECTANGLE', finish.id, {
    name: 'Gradient',
    x: 100,
    y: 320,
    width: 600,
    height: 240,
    fills: [gradient]
  })
  graph.createNode('ELLIPSE', finish.id, {
    name: 'Sun',
    x: 900,
    y: 320,
    width: 340,
    height: 340,
    fills: [radial]
  })
  graph.createNode('TEXT', finish.id, {
    ...body,
    name: 'Gradient label',
    x: 100,
    y: 660,
    width: 970,
    text: 'Gradient title',
    fontSize: 80,
    fills: [gradient]
  })
  graph.createNode('RECTANGLE', finish.id, {
    name: 'Shadow',
    x: 1340,
    y: 320,
    width: 150,
    height: 240,
    opacity: 0.5,
    fills: [{ ...colorToFill('#000000'), opacity: 0.5 }]
  })
  return { graph, page, slides: [start, finish] }
}
