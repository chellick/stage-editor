import type { Tool } from './ink'
import type { PresenterCommand } from './schema'

export const toolKeys = {
  pointer: 'A',
  laser: 'L',
  spot: 'S',
  pen: 'I',
  highlighter: 'H',
  eraser: 'E'
} satisfies Record<Tool, string>
const modes = new Map(Object.entries(toolKeys).map(([key, value]) => [value, key as Tool]))
const next = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n', 'N'])
const previous = new Set(['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p', 'P'])

export function shortcut(
  event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey'>,
  count: number,
  selected: Tool
): Exclude<PresenterCommand, { type: 'hello' | 'bye' | 'thumbnail' | 'moderate' }> | null {
  const { key } = event
  const letter = key.toUpperCase()
  if (event.altKey) return null
  if (letter === 'Z') return { type: 'undo' }
  if (event.ctrlKey || event.metaKey) return null
  if (next.has(key)) return { type: 'next' }
  if (previous.has(key)) return { type: 'previous' }
  if (key === 'Home') return { type: 'slide', index: 0 }
  if (key === 'End') return { type: 'slide', index: Math.max(0, count - 1) }
  if (letter === 'K') return { type: 'pause' }
  if (letter === 'C') return { type: 'clear' }
  if (letter === 'B' || letter === 'W')
    return { type: 'blank', color: letter === 'B' ? 'black' : 'white' }
  const tool = modes.get(letter)
  return tool ? { type: 'tool', tool: selected === tool ? 'pointer' : tool } : null
}

export function ownsKey(target: Element | null, event: KeyboardEvent) {
  if (!(target instanceof HTMLElement)) return false
  if (event.key === 'Backspace' && target.closest('.stage-prototype')) return true
  if (target.isContentEditable || target.matches('input,select,textarea')) return true
  return (event.key === ' ' || event.key === 'Enter') && !!target.closest('button,a,[role=button]')
}
