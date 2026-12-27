import { describe, expect, test } from 'bun:test'

import * as v from 'valibot'

import {
  compressInk,
  expandInk,
  createInk,
  newBoard,
  svgPath,
  type InkCommand,
  type Point
} from '@/app/editor/present/ink'
import { fit } from '@/app/editor/present/ink-canvas'
import { shortcut } from '@/app/editor/present/keys'
import { presenterCommandSchema, presenterUpdateSchema } from '@/app/editor/present/schema'
import { readTimer, startTimer, toggleTimer } from '@/app/editor/present/timer'

function setup() {
  const ink = createInk()
  let board = newBoard()
  function enter(id: string) {
    board = ink.enter(board, { id, width: 1600, height: 900 })
  }
  function apply(action: InkCommand) {
    board = ink.apply(board, action)
  }
  function drag(from: Point, to: Point) {
    apply({ type: 'gesture', id: board.id, phase: 'down', point: from })
    apply({ type: 'gesture', id: board.id, phase: 'up', point: to })
  }
  enter('a')
  return {
    enter,
    apply,
    drag,
    get view() {
      return board
    }
  }
}
describe('annotation controller', () => {
  test('drawings remember their slide, ignore stale or blank input and undo independently', () => {
    const s = setup()
    s.apply({ type: 'tool', tool: 'pen' })
    s.drag({ x: -10, y: 15 }, { x: 1602, y: 22 })
    const mark = s.view.strokes[0]
    expect(mark.points).toEqual([
      { x: 0, y: 15 },
      { x: 1600, y: 22 }
    ])
    expect(svgPath(mark)).toMatch(/^M0 15 Q/)
    s.enter('b')
    s.apply({ type: 'gesture', id: 'a', phase: 'down', point: { x: 1, y: 5 } })
    expect(s.view.strokes).toHaveLength(0)
    s.apply({ type: 'blank', color: 'white' })
    s.drag({ x: 1, y: 1 }, { x: 3, y: 3 })
    expect(s.view.strokes).toHaveLength(0)
    s.apply({ type: 'blank', color: 'black' })
    expect(s.view.blank).toBe('black')
    s.apply({ type: 'blank', color: 'black' })
    s.apply({ type: 'tool', tool: 'highlighter' })
    s.drag({ x: 0, y: 1 }, { x: 900, y: 1 })
    expect(s.view.strokes[0].highlight).toBe(true)
    s.apply({ type: 'undo' })
    s.enter('a')
    expect(s.view.strokes).toEqual([mark])
    s.apply({ type: 'clear' })
    s.enter('a')
    expect(s.view.strokes).toHaveLength(0)
  })
  test('an eraser intersecting between distant samples removes just that stroke', () => {
    const s = setup()
    s.apply({ type: 'tool', tool: 'pen' })
    s.drag({ x: 0, y: 80 }, { x: 1400, y: 100 })
    s.drag({ x: 0, y: 260 }, { x: 1400, y: 260 })
    s.apply({ type: 'tool', tool: 'eraser' })
    s.drag({ x: 700, y: 90 }, { x: 700, y: 96 })
    expect(s.view.strokes.map((mark) => mark.points[0].y)).toEqual([260])
  })
  test('long annotations stay bounded and serializable', () => {
    const s = setup()
    s.apply({ type: 'tool', tool: 'pen' })
    for (let i = 0; i < 110; i++) s.drag({ x: i, y: 0 }, { x: i, y: 900 })
    expect(s.view.strokes).toHaveLength(100)
    expect(s.view.strokes[0].points[0].x).toBe(10)
    expect(v.is(presenterUpdateSchema, s.view)).toBe(true)
    expect(
      v.is(presenterCommandSchema, {
        type: 'gesture',
        phase: 'move',
        point: { x: 10, y: 20 },
        id: 'a'
      })
    ).toBe(true)
    expect(
      v.is(presenterCommandSchema, {
        type: 'gesture',
        phase: 'move',
        point: { x: Infinity, y: 20 },
        id: 'a'
      })
    ).toBe(false)
    expect(v.is(presenterCommandSchema, { type: 'slide', index: -1 })).toBe(false)
  })
  test('projector letterboxing does not shift speaker pointer coordinates', () => {
    const s = setup()
    expect(fit(s.view, 800, 550)).toEqual({ x: 0, y: 50, scale: 0.5 })
    expect(fit(s.view, 1000, 450)).toEqual({ x: 100, y: 0, scale: 0.5 })
    s.apply({ type: 'tool', tool: 'laser' })
    s.apply({ type: 'gesture', id: 'a', phase: 'move', point: { x: 160, y: 260 } })
    expect(s.view.pointer).toEqual({ x: 160, y: 260 })
    s.apply({ type: 'tool', tool: 'spot' })
    expect(s.view.pointer).toBeNull()
  })
})
test('keyboard tool toggles never take over unrelated platform commands', () => {
  const key = { metaKey: false, ctrlKey: false, altKey: false, key: 'I' }
  expect(shortcut(key, 7, 'pointer')).toEqual({ type: 'tool', tool: 'pen' })
  expect(shortcut(key, 7, 'pen')).toEqual({ type: 'tool', tool: 'pointer' })
  expect(shortcut({ ...key, metaKey: true }, 7, 'pointer')).toBeNull()
  expect(shortcut({ ...key, ctrlKey: true, key: 'z' }, 7, 'pen')).toEqual({ type: 'undo' })
  expect(shortcut({ ...key, key: 'End' }, 7, 'pen')).toEqual({ type: 'slide', index: 6 })
})
test('speaker timer freezes, resumes without jumping and shows overtime', () => {
  const up = startTimer(500)
  expect(readTimer(up, 3723500).text).toBe('1:02:03')
  const down = startTimer(500, 1)
  const held = toggleTimer(down, 30500)
  expect(readTimer(held, 80500)).toEqual({ text: '0:30', expired: false })
  const resume = toggleTimer(held, 80500)
  expect(readTimer(resume, 110500)).toEqual({ text: '0:00', expired: true })
  expect(readTimer(resume, 116500)).toEqual({ text: '+0:06', expired: true })
})

test('annotated slides broadcast only the changed suffix and a pointer', () => {
  const s = setup()
  s.apply({ type: 'tool', tool: 'pen' })
  for (let i = 0; i < 80; i++) s.drag({ x: i, y: 0 }, { x: i, y: 900 })
  const full = s.view
  expect(compressInk(full, null)).toBe(full)
  s.apply({ type: 'tool', tool: 'laser' })
  s.apply({ type: 'gesture', id: 'a', phase: 'move', point: { x: 50, y: 100 } })
  const delta = compressInk(s.view, full)
  expect(delta.strokes).toHaveLength(0)
  expect(v.is(presenterUpdateSchema, delta)).toBe(true)
  if (delta.type !== 'delta') throw new Error('Expected pointer update')
  const live = expandInk(full, delta)
  expect(live).toEqual(s.view)
  s.apply({ type: 'undo' })
  const undo = compressInk(s.view, live)
  if (undo.type !== 'delta') throw new Error('Expected undo')
  expect(undo.keep).toBe(79)
  expect(expandInk(live, undo)).toEqual(s.view)
  s.enter('b')
  expect(expandInk(s.view, undo)).toBe(s.view)
  expect(compressInk(s.view, live)).toBe(s.view)
})
