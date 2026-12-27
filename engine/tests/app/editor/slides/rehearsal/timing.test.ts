import { afterEach, describe, expect, test } from 'bun:test'

import { createDocumentGraph, createEditor, type Editor } from '@open-pencil/core'
import { createSlidePlayer } from '@open-pencil/core/present'
import {
  defaultSlideTransition,
  presentedSlides,
  timedBuild
} from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createRecorder } from '@/app/editor/slides/rehearsal/recorder'
import { manualPlayback, reviewSlide, saveTimings } from '@/app/editor/slides/rehearsal/timing'

const editors: Editor[] = []
afterEach(() => {
  for (const editor of editors.splice(0)) editor.dispose()
})
function setup() {
  const editor = createEditor()
  editors.push(editor)
  editor.replaceGraph(createDocumentGraph('slides', 'light'))
  const { graph, state } = editor
  const page = state.currentPageId
  const [first] = presentedSlides(graph, page)
  const second = expectDefined(editor.addSlide(first))
  const make = (name: string) => graph.createNode('RECTANGLE', first, { name }).id
  const title = make('Title')
  const card = make('Card')
  const dot = make('Dot')
  editor.addLayerAnimations([title, card, dot])
  editor.setLayerAnimations([card], (animation) => ({
    ...animation,
    trigger: 'WITH_PREVIOUS',
    delay: 0.15
  }))
  editor.setLayerAnimations([dot], (animation) => ({ ...animation, delay: 0.05 }))
  return { editor, graph, page, first, second, title, card, dot }
}
const position = (index: number, played: number, moving = false, paused = false) => ({
  index,
  played,
  moving,
  paused
})
describe('timings rehearsed by the presenter', () => {
  test('time spent paused and in slide transitions is excluded from a take', () => {
    const { editor, graph, first, second } = setup()
    editor.setSlideTransition([first], { ...defaultSlideTransition(), duration: 0.5 })
    const record = createRecorder(graph, [first, second], position(0, 0), 100)
    record.update(position(0, 1, true), 101)
    record.update(position(0, 1, false, true), 102)
    expect(record.elapsed(103)).toBe(2)
    record.update(position(0, 1), 104)
    record.update(position(0, 2, true), 105)
    record.update(position(1, 0, true), 106)
    const [one, two] = record.finish(110)
    expect(one.seconds).toBe(4)
    expect([...one.waits.values()]).toEqual([1, 1.3])
    expect(two.seconds).toBe(3.5)
    expect(record.total(110)).toBe(8)
  })
  test('a partial build stays unchecked, a restart keeps the newest complete performance', () => {
    const { graph, first, second } = setup()
    const record = createRecorder(graph, [first, second], position(0, 0), 0)
    record.update(position(0, 1), 1)
    expect(record.finish(2)[0].include).toBeFalse()
    record.update(position(0, 0), 2)
    record.restart(2)
    record.update(position(0, 1), 3)
    record.update(position(0, 2), 3.1)
    const [take] = record.finish(3.2)
    expect(take.include).toBeTrue()
    expect(take.minimum).toBe(2.4)
    expect(take.seconds).toBe(take.minimum)
  })
  test('one undo restores all of the original object and slide timings', () => {
    const { editor, graph, first, second, page, card } = setup()
    const take = reviewSlide(graph, first, 0, [1, 3], 4)
    saveTimings(editor, 'Apply', [take])
    const [step] = timedBuild(graph, first)
    expect(step.onClick).toBeFalse()
    expect(step.layers.map((item) => item.start)).toEqual([1, 1.15, 3.05])
    expect(graph.getNode(card)?.animation?.trigger).toBe('WITH_PREVIOUS')
    const player = createSlidePlayer(graph, [first, second])
    player.start(10)
    expect(player.dueAt()).toBe(14)
    player.tick(14)
    expect(player.index).toBe(1)
    const manual = manualPlayback(graph, page)
    expect(manual.saved).toBeTrue()
    expect(timedBuild(manual.graph, first)).toHaveLength(2)
    expect(timedBuild(graph, first)).toHaveLength(1)
    editor.undo.undo()
    expect(timedBuild(graph, first)).toHaveLength(2)
    expect(graph.getNode(first)?.slide?.transition).toBeNull()
  })
  test('clearing a previous take respects newer edits and restores preexisting auto timings', () => {
    const { editor, graph, first, title, page } = setup()
    editor.setSlideTransition([first], {
      ...defaultSlideTransition(),
      timing: { type: 'AFTER_DELAY', delay: 8 }
    })
    saveTimings(editor, 'Apply', [reviewSlide(graph, first, 0, [1, 3], 4)])
    editor.setLayerAnimations([title], (a) => ({ ...a, delay: 1.75, style: 'ZOOM' }))
    const manual = manualPlayback(graph, page)
    expect(manual.graph.getNode(first)?.slide?.transition?.timing.type).toBe('ON_CLICK')
    saveTimings(editor, 'Remove', null)
    expect(graph.getNode(first)?.slide?.transition?.timing).toEqual({
      type: 'AFTER_DELAY',
      delay: 8
    })
    expect(graph.getNode(title)?.animation).toMatchObject({
      style: 'ZOOM',
      delay: 1.75,
      trigger: 'AFTER_PREVIOUS'
    })
    expect(manualPlayback(graph, page).saved).toBeFalse()
  })
})

test('stored cue delays round-trip in a deck and remain reversible', async () => {
  const { editor, graph, first, title, page } = setup()
  const { exportFigFile, parseFigFile } = await import('@open-pencil/core/io/formats/fig')
  saveTimings(editor, 'Apply', [reviewSlide(graph, first, 0, [1, 3], 4)])
  expect(graph.getNode(title)?.animation?.delay).toBe(1)
  const bytes = await exportFigFile(graph)
  const restored = await parseFigFile(bytes.slice().buffer, { populate: 'first-page' })
  const restoredPage = restored.getPages()[0].id
  const [slide] = presentedSlides(restored, restoredPage)
  expect(restored.getNode(slide)?.slide?.transition?.timing).toMatchObject({
    type: 'AFTER_DELAY',
    delay: 4
  })
  expect(timedBuild(restored, slide)).toHaveLength(1)
  const manual = manualPlayback(restored, restoredPage)
  expect(manual.saved).toBeTrue()
  expect(timedBuild(manual.graph, slide)).toHaveLength(2)
  expect(manualPlayback(graph, page).ids).toContain(first)
})
