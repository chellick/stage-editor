import { clamp } from 'es-toolkit/math'

import {
  pigments,
  type Board,
  type InkCommand,
  type Point,
  type Mark,
  type InkDelta
} from './schema'
export {
  pigments,
  tools,
  type Board,
  type InkCommand,
  type Mark,
  type Point,
  type Tool
} from './schema'

export function newBoard(): Board {
  return {
    type: 'board',
    id: '',
    width: 1920,
    height: 1080,
    tool: 'pointer',
    color: pigments[0],
    blank: null,
    paused: false,
    strokes: [],
    pointer: null
  }
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const strokeWidth = (mark: Mark, width: number) => width * (mark.highlight ? 0.018 : 0.003)
export function svgPath(mark: Mark) {
  const [first, ...points] = mark.points
  if (!first) return ''
  let d = 'M' + first.x + ' ' + first.y
  let previous = first
  for (const p of points) {
    d +=
      ' Q' +
      previous.x +
      ' ' +
      previous.y +
      ' ' +
      (p.x + previous.x) / 2 +
      ' ' +
      (p.y + previous.y) / 2
    previous = p
  }
  return d + ' L' + (previous.x + 0.001) + ' ' + previous.y
}

/** A sparse pointer trace must still erase when touched between two samples. */
function touches(mark: Mark, point: Point, radius: number) {
  let a = mark.points[0]
  for (const b of mark.points) {
    const dx = b.x - a.x,
      dy = b.y - a.y
    const t = clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1)
    if (distance(point, { x: a.x + dx * t, y: a.y + dy * t }) <= radius) return true
    a = b
  }
  return false
}

/** In-memory ink belongs to a single presentation. A slide's annotations
 * return when revisited and never modify the graph, file, notes or undo stack. */
export function createInk() {
  const pages = new Map<string, Mark[]>()
  let draft: Mark | null = null
  function enter(board: Board, slide: { id: string; width: number; height: number }): Board {
    draft = null
    const { id, width, height } = slide
    return {
      ...board,
      id,
      width: Math.max(1, width),
      height: Math.max(1, height),
      pointer: null,
      strokes: pages.get(id) ?? []
    }
  }
  function gesture(board: Board, command: Extract<InkCommand, { type: 'gesture' }>): Board {
    if (command.phase === 'leave') return { ...board, pointer: null }
    const p = {
      x: clamp(command.point.x, 0, board.width),
      y: clamp(command.point.y, 0, board.height)
    }
    if (board.tool === 'laser' || board.tool === 'spot') return { ...board, pointer: p }
    if (board.tool === 'pointer') return board
    if (board.tool === 'eraser') {
      const strokes = board.strokes.filter(
        (mark) => !touches(mark, p, board.width * 0.01 + strokeWidth(mark, board.width) / 2)
      )
      if (strokes.length === board.strokes.length) return board
      pages.set(board.id, strokes)
      return { ...board, strokes }
    }
    if (command.phase === 'down')
      draft = { color: board.color, highlight: board.tool === 'highlighter', points: [p] }
    if (!draft) return board
    const current = draft.points
    const last = current.at(-1)
    if (last && distance(last, p) >= board.width * 0.0008) {
      const points =
        current.length >= 3000 ? current.filter((_, index) => index % 2 === 0) : current
      draft = { ...draft, points: [...points, p] }
    }
    const strokes = [...(pages.get(board.id) ?? []).slice(-99), draft]
    if (command.phase === 'up') {
      pages.set(board.id, strokes)
      draft = null
    }
    return { ...board, strokes }
  }
  function apply(board: Board, command: InkCommand): Board {
    if (command.type === 'gesture' && command.id !== board.id) return board
    if (command.type === 'gesture' && board.blank) return board
    if (command.type !== 'gesture' || command.phase === 'leave') draft = null
    switch (command.type) {
      case 'tool':
        return { ...board, tool: command.tool, pointer: null }
      case 'color':
        return { ...board, color: command.color }
      case 'blank':
        return {
          ...board,
          blank: board.blank === command.color ? null : command.color,
          pointer: null
        }
      case 'pause':
        return { ...board, paused: !board.paused }
      case 'undo':
      case 'clear': {
        const strokes = command.type === 'clear' ? [] : board.strokes.slice(0, -1)
        pages.set(board.id, strokes)
        return { ...board, strokes }
      }
      case 'gesture':
        return gesture(board, command)
    }
  }
  return { enter, apply }
}

/** BroadcastChannel preserves ordering. Reuse unchanged stroke references, so
 * cursor motion costs a single point regardless of the amount of existing ink.
 * A new viewer or a slide change always receives a complete state. */
export function compressInk(board: Board, previous: Board | null): Board | InkDelta {
  if (!previous || previous.id !== board.id) return board
  let keep = 0
  while (keep < board.strokes.length && previous.strokes[keep] === board.strokes[keep]) keep++
  return { ...board, type: 'delta', keep, strokes: board.strokes.slice(keep) }
}

export function expandInk(board: Board, change: InkDelta): Board {
  const { keep, strokes, ...next } = change
  if (board.id !== change.id || keep > board.strokes.length || keep + strokes.length > 100)
    return board
  return { ...next, type: 'board', strokes: [...board.strokes.slice(0, keep), ...strokes] }
}
