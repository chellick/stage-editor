import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { readPrototype, slideRows, withPrototype } from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

/** One prototype behind a clipped parent and a foreground badge. A second
 * independently navigates from the same images after a native delay. */
export async function makePrototypeLayers(input: Uint8Array) {
  const graph = await parseFigFile(input, { populate: 'all' })
  const page = graph.getPages()[0]
  const [slide] = slideRows(graph, page.id).flat()
  const original = expectDefined(graph.getChildren(slide.id).find((n) => readPrototype(n)))
  const frame = graph.createNode('FRAME', slide.id, {
    x: 200,
    y: 150,
    width: 300,
    height: 710,
    clipsContent: true,
    fills: [],
    name: 'Cropped viewport'
  })
  graph.reparentNode(original.id, frame.id)
  graph.updateNode(original.id, { x: 0, y: 0, width: 390, height: 780 })
  const copy = expectDefined(
    graph.cloneTree(original.id, slide.id, {
      x: 900,
      y: 150,
      width: 390,
      height: 780,
      name: 'Auto copy'
    })
  )
  const data = expectDefined(readPrototype(copy))
  const start = data.frames[0]
  start.actions.push({ ...start.actions[0], delay: 0.65, label: 'Timed', points: [] })
  graph.updateNode(copy.id, { pluginData: withPrototype(copy, data) })
  graph.createNode('RECTANGLE', slide.id, {
    x: 240,
    y: 412,
    width: 180,
    height: 110,
    name: 'Front badge',
    fills: [colorToFill('#ff00ff')]
  })
  graph.updateNode(slide.id, { slide: { skipped: false, notes: 'TWO COPIES', transition: null } })
  return exportFigFile(graph, { pageId: page.id, documentName: 'Prototype layers' })
}
