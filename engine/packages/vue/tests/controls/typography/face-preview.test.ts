import { expect, test } from 'bun:test'

import { computed, effectScope } from 'vue'

import { createEditor } from '@open-pencil/core'
import { createDeferred } from '@open-pencil/std/async'

import { createTypographyActions } from '#vue/controls/typography/actions'

function setup(waitForFonts = false) {
  const editor = createEditor()
  const page = editor.state.currentPageId
  const first = editor.graph.createNode('TEXT', page, {
    text: 'First',
    fontWeight: 600,
    fontVariations: [{ axis: 'wght', value: 560 }],
    styleRuns: [{ start: 2, length: 3, style: { fontWeight: 500 } }]
  })
  const second = editor.graph.createNode('TEXT', page, {
    text: 'Second',
    fontWeight: 300,
    italic: true
  })
  editor.select([first.id, second.id])
  const waiting = createDeferred<void>()
  const scope = effectScope()
  const actions = scope.run(() =>
    createTypographyActions({
      editor,
      nodes: computed(() => [first, second]),
      activeFormatting: computed(() => []),
      supports: () => true,
      options: waitForFonts ? { fontLoader: { load: () => waiting.promise } } : {}
    })
  )
  if (!actions) throw new Error('Expected typography actions')
  return { editor, first, second, actions, scope, waiting }
}

test('hover restores each layer, its ranges and variable axes without adding an undo step', async () => {
  const { editor, first, second, actions, scope } = setup()
  const original = structuredClone([first, second])
  await actions.previewFace('Thin')
  expect([first.fontWeight, second.fontWeight]).toEqual([100, 100])
  expect(second.fontStyle).toBe('Thin')
  expect(first.fontVariations).toEqual([])
  await actions.previewFace('Black')
  expect([first.fontWeight, second.fontWeight]).toEqual([900, 900])
  await actions.previewFace(null)
  expect([first, second]).toEqual(original)
  expect(editor.undo.canUndo).toBe(false)
  await actions.previewFace('Bold')
  scope.stop()
  expect([first, second]).toEqual(original)
  editor.dispose()
})

test('clicking the previewed face records only the edit, even for mixed weights', async () => {
  const { editor, first, second, actions, scope } = setup()
  await actions.previewFace('Thin')
  await actions.previewFace('Bold')
  await actions.setFace('Bold')
  await actions.previewFace(null)
  expect([first.fontWeight, second.fontWeight]).toEqual([700, 700])
  editor.undoAction()
  expect([first.fontWeight, second.fontWeight]).toEqual([600, 300])
  expect(editor.undo.canUndo).toBe(false)
  scope.stop()
  editor.dispose()
})

test('late font loads cannot overwrite a newer hover or a changed selection', async () => {
  const { editor, first, second, actions, scope, waiting } = setup(true)
  const old = actions.previewFace('Black')
  const next = actions.previewFace('Thin')
  waiting.resolve()
  await Promise.all([old, next])
  expect(first.fontWeight).toBe(100)
  const cancelled = actions.previewFace('Bold')
  editor.select([second.id])
  await cancelled
  expect([first.fontWeight, second.fontWeight]).toEqual([600, 300])
  expect(editor.undo.canUndo).toBe(false)
  scope.stop()
  editor.dispose()
})
