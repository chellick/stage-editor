import { afterEach, expect, test } from 'bun:test'

import { createDocumentGraph, createEditor, type Editor } from '@open-pencil/core'
import { slideSettings } from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

import { applySuggestions, documentContext, type Suggestion } from '@/app/editor/slides/outline/gpt'

const opened: Editor[] = []
afterEach(() => {
  for (const editor of opened.splice(0)) editor.dispose()
})
function fixture() {
  const editor = createEditor({ graph: createDocumentGraph('slides', 'light') })
  opened.push(editor)
  const { graph } = editor
  const slide = expectDefined(editor.state.focusedSlideId)
  const title = graph.createNode('TEXT', slide, { text: 'First' })
  const subtitle = graph.createNode('TEXT', slide, { text: 'Second' })
  graph.createNode('TEXT', slide, { text: 'Not shared', visible: false })
  editor.setSlideNotes(slide, 'Private')
  editor.select([title.id])
  const suggestions = (): Suggestion[] =>
    documentContext(editor, 'slide', true).targets.map((target) => ({
      ...target,
      text: target.field.value + ' edited',
      checked: true
    }))
  return { editor, graph, slide, title, subtitle, suggestions }
}

test('the chosen context is text-only and presenter notes are opt-in', () => {
  const { editor } = fixture()
  const fields = documentContext(editor, 'selection', false).targets.map((t) => t.field)
  expect(fields).toEqual([{ id: 't1', slide: 1, kind: 'text', value: 'First', editable: true }])
  expect(documentContext(editor, 'none', true).targets).toEqual([])
  expect(documentContext(editor, 'deck', false).targets.map((t) => t.field.value)).toEqual([
    'First',
    'Second'
  ])
  expect(documentContext(editor, 'slide', true).targets.map((t) => t.field.value)).toEqual([
    'First',
    'Second',
    'Private'
  ])
})

test('apply checked edits and notes as a single undoable change', () => {
  const { editor, graph, slide, title, subtitle, suggestions } = fixture()
  const draft = suggestions()
  draft[1].checked = false
  const notes = () => slideSettings(expectDefined(graph.getNode(slide)))?.notes
  expect(applySuggestions(editor, draft, 'GPT')).toBe(true)
  expect(graph.getNode(title.id)?.text).toBe('First edited')
  expect(graph.getNode(subtitle.id)?.text).toBe('Second')
  expect(notes()).toBe('Private edited')
  editor.undo.undo()
  expect(graph.getNode(title.id)?.text).toBe('First')
  expect(notes()).toBe('Private')
})

test('stale or locked targets prevent partial changes', () => {
  const { editor, graph, title, subtitle, suggestions } = fixture()
  const draft = suggestions()
  graph.updateNode(subtitle.id, { text: 'Changed locally' })
  expect(applySuggestions(editor, draft, 'GPT')).toBe(false)
  expect(graph.getNode(title.id)?.text).toBe('First')
  graph.updateNode(subtitle.id, { text: 'Second', locked: true })
  expect(applySuggestions(editor, draft, 'GPT')).toBe(false)
  expect(graph.getNode(title.id)?.text).toBe('First')
  expect(suggestions()[1].field.editable).toBe(false)
})

test('large context is refused and selection remains available', () => {
  const { editor, graph, subtitle } = fixture()
  graph.updateNode(subtitle.id, { text: 'a'.repeat(36001) })
  expect(documentContext(editor, 'slide', false).overflow).toBe(true)
  expect(documentContext(editor, 'selection', false).overflow).toBe(false)
})
