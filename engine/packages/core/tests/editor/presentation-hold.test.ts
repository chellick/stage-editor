import { expect, spyOn, test } from 'bun:test'

import {
  defaultSlideSettings,
  defaultSlideTransition,
  slideRows
} from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createEditor } from '#core/editor'
import { createDocumentGraph } from '#core/editor/document-settings'

test('pause holds a transition while wall time advances, resume continues at the same position', () => {
  const editor = createEditor()
  let now = 1000
  const clock = spyOn(performance, 'now').mockImplementation(() => now)
  try {
    editor.replaceGraph(createDocumentGraph('slides', 'light'))
    const slide = expectDefined(slideRows(editor.graph, editor.state.currentPageId)[0][0])
    editor.addSlide(slide.id)
    editor.graph.updateNode(slide.id, {
      slide: {
        ...defaultSlideSettings(),
        transition: { ...defaultSlideTransition(), style: 'DISSOLVE', duration: 1 }
      }
    })
    editor.present(slide.id)
    editor.presentNext()
    now += 330
    editor.pausePresentation(true)
    const scene = editor.presentationScene()
    expect(scene.slides).toHaveLength(2)
    expect(editor.state.presentation?.paused).toBe(true)
    now += 68000
    expect(editor.presentationScene()).toEqual(scene)
    editor.pausePresentation(false)
    expect(editor.presentationScene().slides[1].frame.opacity).toBeCloseTo(
      scene.slides[1].frame.opacity
    )
    now += 400
    expect(editor.presentationScene()).not.toEqual(scene)
    editor.stopPresenting()
    expect(editor.state.presentation).toBeNull()
    editor.present(slide.id)
    expect(editor.state.presentation?.index).toBe(0)
    expect(editor.state.presentation?.paused).toBeFalsy()
  } finally {
    editor.dispose()
    clock.mockRestore()
  }
})
