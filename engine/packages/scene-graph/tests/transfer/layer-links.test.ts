import { expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'
import { readLayerLink, withLayerLink } from '@open-pencil/scene-graph/slides'
import { remapCopiedReferences } from '@open-pencil/scene-graph/transfer'

test('link targets stay on same-document duplicates and follow cross-document copies', () => {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  const target = graph.createNode('SLIDE', page.id, {})
  const copy = graph.createNode('SLIDE', page.id, {})
  const button = graph.createNode('RECTANGLE', page.id, {
    pluginData: withLayerLink(page, { type: 'NODE', value: target.id })
  })
  const ids = new Map([
    [target.id, copy.id],
    [button.id, button.id]
  ])
  remapCopiedReferences(graph, ids)
  expect(readLayerLink(button)?.value).toBe(target.id)
  remapCopiedReferences(graph, ids, { followTextLinks: true })
  expect(readLayerLink(button)?.value).toBe(copy.id)
  graph.updateNode(button.id, { pluginData: withLayerLink(button, null) })
  expect(readLayerLink(button)).toBeNull()
})
