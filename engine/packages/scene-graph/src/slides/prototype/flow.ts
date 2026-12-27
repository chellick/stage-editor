import type { Flow } from './schema'

/** One row per action, in execution order. Actions on the same trigger form a sequence. */
export const triggerNames = {
  click: 'ON_CLICK',
  hover: 'ON_HOVER',
  press: 'ON_PRESS',
  drag: 'DRAG',
  enter: 'MOUSE_ENTER',
  leave: 'MOUSE_LEAVE',
  down: 'MOUSE_DOWN',
  up: 'MOUSE_UP',
  key: 'ON_KEY_DOWN',
  time: 'AFTER_TIMEOUT'
} as const
export const triggers = [
  'click',
  'hover',
  'press',
  'drag',
  'enter',
  'leave',
  'down',
  'up',
  'key',
  'time'
] as const
export type Trigger = keyof typeof triggerNames
export function triggerFromNative(name: string): Trigger | undefined {
  if (name === 'MOUSE_IN') return 'enter'
  if (name === 'MOUSE_OUT') return 'leave'
  return triggers.find((k) => triggerNames[k] === name)
}
export const modes = ['go', 'open', 'swap', 'back', 'close'] as const
export const transitions = ['cut', 'smart', 'fade', 'push', 'slide'] as const
export const directions = ['right', 'left', 'top', 'bottom'] as const
export const curves = ['both', 'linear', 'in', 'out', 'spring'] as const
export function triggerOf(action: Flow): Trigger {
  return action.trigger ?? (action.delay === undefined ? 'click' : 'time')
}
