import { createDocumentGraph } from '@open-pencil/core'
import { exportFigFile } from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { colorToFill } from '@open-pencil/scene-graph/color'
import {
  createSlide,
  defaultLayerAnimation,
  defaultSlideSettings,
  defaultSlideTransition,
  slideRows
} from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

/** One private slide between the first and second presented slides. The first
 * build groups two objects together, then a second click brings in a label. */
export async function makeSpotlightDeck() {
  const graph = createDocumentGraph('slides', 'light')
  const [first] = slideRows(graph, graph.getPages()[0].id).flat()
  const row = expectDefined(first.parentId)
  const privateSlide = createSlide(graph, row)
  const second = createSlide(graph, row)
  const third = createSlide(graph, row)
  graph.updateNode(privateSlide.id, {
    slide: { ...defaultSlideSettings(), notes: 'DO_NOT_SEND', skipped: true }
  })
  graph.createNode('TEXT', privateSlide.id, {
    text: 'DO_NOT_SEND',
    width: 900,
    height: 200,
    fontSize: 100
  })
  const pages = [first, second, third]
  for (const [index, slide] of pages.entries()) {
    const ink = ['#faf7f0', '#182e28', '#242544'][index]
    const accent = ['#ceff84', '#fb835d', '#fdce42'][index]
    graph.updateNode(slide.id, {
      width: 1920,
      height: 1080,
      fills: [colorToFill(['#1a2833', '#cee8dc', '#eae5fe'][index])],
      slide: {
        ...defaultSlideSettings(),
        notes: 'PRIVATE / presenter ' + index,
        transition: { ...defaultSlideTransition(), style: 'PUSH_FROM_RIGHT', duration: 0.35 }
      }
    })
    function label(text: string, x: number, y: number, size: number, width: number, color = ink) {
      return graph.createNode('TEXT', slide.id, {
        name: text,
        text,
        fontFamily: 'Inter',
        fontWeight: 600,
        fontSize: size,
        width,
        height: size * 1.35,
        x,
        y,
        fills: [colorToFill(color)]
      })
    }
    const headings = [
      ['Working', 'together'],
      ['Sharing', 'the stage'],
      ['Your', 'questions']
    ]
    label('Studio  /  Field notes', 108, 88, 40, 890)
    label('0' + String(index + 1) + '   /   03', 1580, 90, 40, 310)
    label(headings[index][0], 96, 310, 164, 1010)
    label(headings[index][1], 96, 493, 164, 1010)
    for (let i = 0; i < 5; i++) {
      const circle = graph.createNode('ELLIPSE', slide.id, {
        x: 1130 + i * 82,
        y: 225 + i * 60,
        width: 370,
        height: 370,
        name: 'Mark ' + i,
        fills: [colorToFill(i % 2 ? ink : accent)]
      })
      if (index === 0 && i >= 3)
        graph.updateNode(circle.id, {
          animation: {
            ...defaultLayerAnimation(i - 3),
            style: 'ZOOM',
            trigger: i === 3 ? 'ON_CLICK' : 'WITH_PREVIOUS',
            duration: 0.35
          }
        })
    }
    const description = label(
      ['01     Two voices, one story', '02     A smooth handoff', '03     Open discussion'][index],
      110,
      895,
      48,
      1380
    )
    if (index === 0)
      graph.updateNode(description.id, {
        animation: { ...defaultLayerAnimation(2), style: 'FADE', duration: 0.32 }
      })
  }
  await initCodec()
  return exportFigFile(graph)
}
