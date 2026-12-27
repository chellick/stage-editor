import { afterEach, expect, test } from 'bun:test'

import { createEditor, createDocumentGraph, type Editor } from '@open-pencil/core'
import { slideRows } from '@open-pencil/scene-graph/slides'

import { audiencePolls } from '@/app/editor/slides/audience/polls'
import { interactions, resetInteraction, revealResults } from '@/app/editor/slides/live'
import { withField } from '@/app/editor/slides/metadata'

const editors: Editor[] = []
afterEach(() => {
  for (const editor of editors.splice(0)) editor.dispose()
})
function setup() {
  const editor = createEditor()
  editors.push(editor)
  const graph = createDocumentGraph('slides', 'light')
  editor.replaceGraph(graph)
  const [slide] = slideRows(graph, graph.getPages()[0].id).flat()
  function add(parent: string, question: string, x = 0, kind = 'poll') {
    const data = { kind, question, visible: false, choices: ['A', 'B'] }
    return graph.createNode('FRAME', parent, {
      width: 400,
      height: 160,
      x,
      y: 40,
      pluginData: withField({ pluginData: [] }, 'live-v1', data)
    })
  }
  const main = add(slide.id, 'Visible')
  const gone = add(slide.id, 'Hidden')
  graph.updateNode(gone.id, { visible: false })
  add(slide.id, 'Outside slide', slide.width + 20)
  add(slide.id, 'Prototype', 0, 'prototype')
  const clip = graph.createNode('FRAME', slide.id, { width: 100, height: 100, clipsContent: true })
  add(clip.id, 'Outside frame', 200)
  editor.present(slide.id)
  return { editor, graph, slide, main, projection: audiencePolls(editor) }
}
test('only visible polls are shared, results remain hidden until explicitly revealed', () => {
  const { graph, slide, main, projection } = setup()
  const polls = projection.collect(slide)
  expect(polls).toEqual([{ key: 1, kind: 'poll', question: 'Visible', choices: ['A', 'B'] }])
  projection.answer({ type: 'vote', id: 'session', key: 1, voter: 'lan-first', index: 0 })
  expect(interactions(graph).get(main.id)?.counts).toEqual([1, 0])
  expect(projection.collect(slide)[0].tallies).toBeUndefined()
  revealResults(graph, main.id, true)
  expect(projection.collect(slide)[0].tallies).toEqual([1, 0])
  projection.answer({ type: 'vote', id: 'session', key: 1, voter: 'lan-first', index: 1 })
  expect(projection.collect(slide)[0].tallies).toEqual([0, 1])
  resetInteraction(graph, main.id)
  expect(projection.collect(slide)[0].key).toBe(2)
  projection.answer({ type: 'vote', id: 'session', key: 1, voter: 'lan-first', index: 0 })
  expect(interactions(graph).get(main.id)).toBeUndefined()
})
test('previous viewers cannot submit a late vote after ending the presentation', () => {
  const { editor, graph, slide, main, projection } = setup()
  projection.collect(slide)
  editor.stopPresenting()
  projection.answer({ type: 'vote', id: 'session', key: 1, voter: 'lan-first', index: 0 })
  expect(interactions(graph).get(main.id)).toBeUndefined()
})
