import { mkdir, writeFile } from 'node:fs/promises'

import { exportFigFile } from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { SceneGraph, type SceneNode } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { withLayerLink } from '@open-pencil/scene-graph/slides'
import { repoPath } from '@open-pencil/test-support/paths'

const ink = '#152820',
  paper = '#fcfbf2',
  green = '#315c45',
  mint = '#d2f19f'
const guid = (localID: number) => ({ sessionID: 22, localID })
function source(node: SceneNode, id: number, fields: Record<string, unknown> = {}) {
  node.source.id = '22:' + id
  node.source.format = 'fig'
  node.source.fig = { ...node.source.fig, rawNodeFields: fields }
}
function action(node: SceneNode, id: number, details: Record<string, unknown>, delay?: number) {
  source(node, id, {
    prototypeInteractions: [
      {
        id: guid(id + 1000),
        event:
          delay === undefined
            ? { interactionType: 'ON_CLICK' }
            : { interactionType: 'AFTER_TIMEOUT', transitionTimeout: delay },
        actions: [details],
        isDeleted: false
      }
    ]
  })
}

export function examplePrototype() {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  page.name = 'Trails'
  function frame(name: string, x: number, fill: string, width = 390, height = 780) {
    return graph.createNode('FRAME', page.id, {
      name,
      x,
      width,
      height,
      clipsContent: true,
      fills: [colorToFill(fill)]
    })
  }
  function text(
    parent: SceneNode,
    label: string,
    y: number,
    size: number,
    color = ink,
    x = 26,
    weight = 500
  ) {
    return graph.createNode('TEXT', parent.id, {
      name: label,
      text: label,
      x,
      y,
      width: parent.width - x * 2,
      height: size * 1.35,
      fontFamily: 'Inter',
      fontWeight: weight,
      fontSize: size,
      textAutoResize: 'HEIGHT',
      fills: [colorToFill(color)]
    })
  }
  function rect(
    parent: SceneNode,
    name: string,
    x: number,
    y: number,
    width: number,
    height: number,
    color: string,
    cornerRadius = 18
  ) {
    return graph.createNode('RECTANGLE', parent.id, {
      name,
      x,
      y,
      width,
      height,
      cornerRadius,
      fills: [colorToFill(color)]
    })
  }
  const browse = frame('Browse', 0, paper)
  const detail = frame('Pine Ridge', 520, ink)
  const overlay = frame('Added to trips', 1070, mint, 314, 230)
  const hidden = frame('PRIVATE DESIGN', 1610, '#ff1111')
  source(browse, 1, { prototypeStartingPoint: { name: 'Explore walks' } })
  source(detail, 2, { scrollDirection: 'VERTICAL' })
  source(overlay, 3, {
    overlayPositionType: 'CENTER',
    overlayBackgroundInteraction: 'CLOSE_ON_CLICK_OUTSIDE'
  })
  source(hidden, 4)
  text(browse, 'FIELD NOTES     /     01', 34, 13, green)
  text(browse, 'Local walks', 78, 42, ink, 26, 700)
  text(browse, 'There is still time to get outside.', 146, 17)
  const card = graph.createNode('FRAME', browse.id, {
    name: 'Open trail',
    x: 22,
    y: 207,
    width: 346,
    height: 380,
    clipsContent: true,
    cornerRadius: 24,
    fills: [colorToFill('#e9c9ad')]
  })
  action(card, 10, {
    connectionType: 'INTERNAL_NODE',
    navigationType: 'NAVIGATE',
    transitionNodeID: guid(2),
    transitionType: 'PUSH_FROM_RIGHT',
    transitionDuration: 0.3,
    easingType: 'OUT_CUBIC'
  })
  card.pluginData = withLayerLink(card, { type: 'NODE', value: detail.id })
  rect(card, 'Sun', 216, 35, 86, 86, '#fc723b', 43)
  rect(card, 'Hill', -57, 90, 314, 314, green, 157)
  rect(card, 'Pine', 85, 147, 391, 391, ink, 195)
  text(card, 'Pine Ridge', 259, 31, paper, 24, 700)
  text(card, '6.4 km     ·     1 h 40 min', 316, 16, paper, 24)
  rect(browse, 'Read more', 22, 635, 346, 75, mint)
  text(browse, 'View trail', 657, 21, ink, 46, 600)
  text(browse, '→', 657, 22, ink, 301)
  const footer = rect(browse, 'Start trail', 22, 635, 346, 75, mint)
  footer.opacity = 0.01
  footer.pluginData = withLayerLink(footer, { type: 'NODE', value: detail.id })
  const url = text(browse, 'Visit site', 737, 13)
  url.pluginData = withLayerLink(url, { type: 'URL', value: 'https://example.invalid/ignore-me' })
  action(text(detail, '←   Back', 38, 18, paper), 11, {
    connectionType: 'BACK',
    transitionType: 'PUSH_FROM_LEFT',
    transitionDuration: 0.2
  })
  text(detail, 'Pine Ridge', 108, 44, paper, 26, 700)
  text(detail, 'FOREST    /    MODERATE', 178, 13, mint)
  rect(detail, 'Bar', 26, 222, 336, 4, mint, 2)
  text(detail, '6.4 km', 261, 38, paper)
  text(detail, 'Point to point', 323, 17, paper)
  text(detail, '1 h 40 min', 373, 38, paper)
  text(detail, 'Estimated time', 435, 17, paper)
  const save = rect(detail, 'Save walk', 22, 535, 346, 72, mint)
  text(detail, 'Add to trips   +', 556, 20, ink, 48, 600)
  action(save, 12, {
    connectionType: 'INTERNAL_NODE',
    navigationType: 'OVERLAY',
    transitionNodeID: guid(3),
    transitionType: 'DISSOLVE',
    transitionDuration: 0.2
  })
  action(text(detail, 'Getting there   ↓', 670, 18, mint), 13, {
    connectionType: 'INTERNAL_NODE',
    navigationType: 'SCROLL_TO',
    transitionNodeID: guid(20),
    transitionType: 'SCROLL_ANIMATE',
    transitionDuration: 0.3
  })
  source(text(detail, 'Getting there', 830, 32, paper), 20)
  text(detail, 'Bus 24 to the last stop. Follow the green signs through the pines.', 904, 20, paper)
  action(text(detail, 'Back to walks', 1112, 18, mint), 14, { connectionType: 'BACK' })
  text(overlay, 'Saved', 37, 38, ink, 25, 700)
  text(overlay, 'Added to your weekend.', 97, 17)
  action(text(overlay, 'Done   ✓', 166, 18), 15, { connectionType: 'CLOSE' })
  return graph
}
export async function prototypeBytes() {
  await initCodec()
  const graph = examplePrototype()
  return exportFigFile(graph, { pageId: graph.getPages()[0].id, documentName: 'Trails' })
}
if (import.meta.main) {
  await mkdir(repoPath('scratch/media/proto'), { recursive: true })
  await writeFile(repoPath('scratch/media/proto/Trails.fig'), await prototypeBytes())
}
