import { useTypography } from '@open-pencil/vue/controls/typography'
import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'
import { useMessages } from '@open-pencil/vue/i18n'

import { loadFont } from '@/app/editor/fonts'
import { requestTextLink } from '@/app/editor/text-link'
import { stageHost } from '@/app/stage/host'
import { stageError, stageAction } from '@/app/stage/session'

import { divider, menuAction as bind } from './model'

export function useTextMenu() {
  const ty = useTypography({ fontLoader: { load: loadFont } })
  const menu = useMessages('menu')
  const labels = useMessages('slideCommands')
  const panels = useMessages('panels')
  const spelling = useMessages('spelling')
  function changeWeight(direction: 1 | -1) {
    const n = ty.node.value
    if (!n) return
    const next =
      direction === 1
        ? Math.floor(n.fontWeight / 100) * 100 + 100
        : Math.ceil(n.fontWeight / 100) * 100 - 100
    for (let weight = next; weight >= 100 && weight <= 900; weight += direction * 100) {
      if (ty.nodes.value.every((node) => ty.supports(node, weight, node.italic))) {
        void ty.setWeight(weight).catch(stageError)
        return
      }
    }
  }
  function alter(prop: 'letterSpacing' | 'lineHeight' | 'fontSize', step: number) {
    const first = ty.node.value
    if (!first) return
    const old = first[prop]
    const before = old ?? { unit: 'PERCENT', value: 120 }
    const value =
      typeof before === 'number'
        ? Math.min(4096, Math.max(1, before + step))
        : {
            ...before,
            value: Math.max(
              prop === 'lineHeight' ? 1 : -100,
              before.value + step * (before.unit === 'PERCENT' && prop === 'lineHeight' ? 5 : 1)
            )
          }
    ty.updateProp(prop, value)
    ty.commitProp(prop, value, old)
  }
  return (canEdit: boolean, hasSelection: boolean): MenuEntry[] => {
    const m = menu.value,
      l = labels.value,
      p = panels.value
    const has = canEdit && ty.nodes.value.length > 0
    return [
      bind('bold', m.bold, ty.toggleBold, has, 'Mod+B'),
      bind('italic', m.italic, ty.toggleItalic, has, 'Mod+I'),
      bind('under', m.underline, () => ty.toggleDecoration('UNDERLINE'), has, 'Mod+U'),
      bind(
        'strike',
        m.strikethrough,
        () => ty.toggleDecoration('STRIKETHROUGH'),
        has,
        'Mod+Shift+X'
      ),
      divider,
      bind('link', m.addLink, requestTextLink, canEdit && hasSelection, 'Mod+Shift+U'),
      divider,
      bind(
        'bullet',
        p.listBulleted,
        () => ty.setListType(ty.listType.value === 'UNORDERED' ? 'NONE' : 'UNORDERED'),
        has,
        'Mod+Shift+8'
      ),
      bind(
        'number',
        p.listNumbered,
        () => ty.setListType(ty.listType.value === 'ORDERED' ? 'NONE' : 'ORDERED'),
        has,
        'Mod+Shift+7'
      ),
      bind('no-list', p.listNone, () => ty.setListType('NONE'), has),
      divider,
      {
        label: p.alignment,
        disabled: !has,
        sub: [
          bind('left', p.alignLeft, () => ty.setAlign('LEFT'), has, 'Mod+Alt+L'),
          bind('center', p.alignCenter, () => ty.setAlign('CENTER'), has, 'Mod+Alt+T'),
          bind('right', p.alignRight, () => ty.setAlign('RIGHT'), has, 'Mod+Alt+R'),
          bind('justify', l.justify, () => ty.setAlign('JUSTIFIED'), has, 'Mod+Alt+J'),
          divider,
          bind('top', p.alignTop, () => ty.setVerticalAlign('TOP'), has),
          bind('middle', p.alignMiddle, () => ty.setVerticalAlign('CENTER'), has),
          bind('bottom', p.alignBottom, () => ty.setVerticalAlign('BOTTOM'), has)
        ]
      },
      {
        label: l.adjust,
        disabled: !has,
        sub: [
          bind('indentMore', l.indentMore, () => ty.changeIndentation(1), has, 'Mod+]'),
          bind('indentLess', l.indentLess, () => ty.changeIndentation(-1), has, 'Mod+['),
          divider,
          bind('size-up', l.sizeUp, () => alter('fontSize', 1), has, 'Mod+Shift+.'),
          bind('size-down', l.sizeDown, () => alter('fontSize', -1), has, 'Mod+Shift+,'),
          bind('weightUp', l.weightUp, () => changeWeight(1), has, 'Mod+Alt+.'),
          bind('weightDown', l.weightDown, () => changeWeight(-1), has, 'Mod+Alt+,'),
          divider,
          bind('space-up', l.spacingUp, () => alter('letterSpacing', 1), has, 'Alt+.'),
          bind('space-down', l.spacingDown, () => alter('letterSpacing', -1), has, 'Alt+,'),
          divider,
          bind('leading-up', l.leadingUp, () => alter('lineHeight', 1), has, 'Alt+Shift+.'),
          bind('leading-down', l.leadingDown, () => alter('lineHeight', -1), has, 'Alt+Shift+,')
        ]
      },
      {
        label: p.textCase,
        disabled: !has,
        sub: [
          bind('original', p.textCaseOriginal, () => ty.setTextCase('ORIGINAL'), has),
          bind('uppercase', p.textCaseUpper, () => ty.setTextCase('UPPER'), has),
          bind('lowercase', p.textCaseLower, () => ty.setTextCase('LOWER'), has),
          bind('title', p.textCaseTitle, () => ty.setTextCase('TITLE'), has)
        ]
      },
      {
        label: l.textDirection,
        disabled: !has,
        sub: [
          bind('auto', l.textAuto, () => ty.setDirection('AUTO'), has),
          bind('ltr', l.textLeft, () => ty.setDirection('LTR'), has),
          bind('rtl', l.textRight, () => ty.setDirection('RTL'), has)
        ]
      },
      ...(stageHost
        ? [
            divider,
            bind(
              'spelling',
              spelling.value.heading + '…',
              () => void stageAction('spelling'),
              canEdit
            )
          ]
        : [])
    ]
  }
}
