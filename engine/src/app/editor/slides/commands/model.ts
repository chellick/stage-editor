import type { HotkeyChord } from '@tanstack/hotkeys'
import { inject, type ComputedRef, type InjectionKey } from 'vue'

import { formatShortcut } from '@open-pencil/vue/editor/commands'
import type { MenuEntry, MenuActionNode } from '@open-pencil/vue/editor/menu-model'
import type { CommandPaletteItem } from '@open-pencil/vue/primitives/CommandPalette'

export type SlideCommands = {
  removeAutoLayout?: MenuActionNode
  object: MenuEntry[]
  text: MenuEntry[]
  vector: MenuEntry[]
  edit: MenuEntry[]
  view: MenuEntry[]
  preferences: MenuEntry[]
  commands: CommandPaletteItem[]
}
export const commandKey: InjectionKey<ComputedRef<SlideCommands>> = Symbol('Slide commands')
export const useSlideCommands = () => inject(commandKey, undefined)
export const divider: MenuEntry = { separator: true }
export type Bind = (
  id: string,
  label: string,
  run: () => void,
  enabled: boolean,
  key?: HotkeyChord
) => MenuActionNode

export function menuAction(
  id: string,
  label: string,
  run: () => void,
  enabled: boolean,
  key?: HotkeyChord
): MenuActionNode {
  return {
    menuId: 'slides-' + id,
    label,
    action: run,
    disabled: !enabled,
    shortcut: key ? formatShortcut(key) : undefined,
    paletteShortcut: key
  }
}
export function leaves(list: MenuEntry[]): MenuActionNode[] {
  return list.flatMap((entry) => (entry.separator ? [] : entry.sub ? leaves(entry.sub) : [entry]))
}
