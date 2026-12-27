import { afterEach, expect, test } from 'bun:test'

import { createDocumentGraph, createEditor, type Editor } from '@open-pencil/core'
import { expectDefined } from '@open-pencil/test-support/assert'

import { removalTargets, removeAutoLayout } from '@/app/editor/slides/commands/auto-layout'

const editors: Editor[] = []
afterEach(() => {
  for (const editor of editors.splice(0)) editor.dispose()
})

function fixture() {
  const editor = createEditor({ graph: createDocumentGraph('slides', 'light') })
  editors.push(editor)
  const { graph } = editor
  const page = expectDefined(editor.state.focusedSlideId)
  const parent = graph.createNode('FRAME', page, { layoutMode: 'VERTICAL', itemSpacing: 24 })
  const inner = graph.createNode('FRAME', parent.id, { layoutMode: 'HORIZONTAL' })
  const child = graph.createNode('TEXT', inner.id, { text: 'Heading' })
  const other = graph.createNode('FRAME', page, { layoutMode: 'VERTICAL' })
  return { editor, graph, parent, inner, child, other }
}

test('removing layout from selected frames preserves nested layouts, then undoes the batch', () => {
  const { editor, graph, parent, inner, other } = fixture()
  editor.select([parent.id, other.id])
  removeAutoLayout(editor, 'Remove')
  expect(graph.getNode(parent.id)?.layoutMode).toBe('NONE')
  expect(graph.getNode(inner.id)?.layoutMode).toBe('HORIZONTAL')
  expect(graph.getNode(other.id)?.layoutMode).toBe('NONE')
  editor.undo.undo()
  expect(graph.getNode(parent.id)?.layoutMode).toBe('VERTICAL')
  expect(graph.getNode(other.id)?.layoutMode).toBe('VERTICAL')
})

test('a child can remove the direct layout once without disabling an outer layout', () => {
  const { editor, parent, inner, child } = fixture()
  editor.select([child.id])
  expect(removalTargets(editor)).toEqual({ parent: true, ids: [inner.id] })
  removeAutoLayout(editor, 'Remove')
  expect(removalTargets(editor)).toBeUndefined()
  expect(editor.graph.getNode(parent.id)?.layoutMode).toBe('VERTICAL')
  editor.undo.undo()
  expect(editor.graph.getNode(inner.id)?.layoutMode).toBe('HORIZONTAL')
})

test('locked ancestors and ambiguous selections are left alone', () => {
  const { editor, graph, child, inner, parent, other } = fixture()
  editor.select([child.id, other.id])
  expect(removalTargets(editor)).toBeUndefined()
  editor.select([child.id])
  graph.updateNode(parent.id, { locked: true })
  expect(removalTargets(editor)).toBeUndefined()
  removeAutoLayout(editor, 'Remove')
  expect(graph.getNode(inner.id)?.layoutMode).toBe('HORIZONTAL')
})
