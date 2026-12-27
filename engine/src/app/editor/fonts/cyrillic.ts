import { ref, shallowRef, watch } from 'vue'

import type { FontFamilyOption } from '@open-pencil/core/text'

const alphabet = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ'
const sample = alphabet + alphabet.toLowerCase()

/** For system families already listed by the host but without a glyph map,
 * changing only the fallback should leave the Russian alphabet unchanged.
 * This is a local preview heuristic, never used to substitute text in a file. */
export function hasSystemCyrillic(
  context: { font: string; measureText: (text: string) => Pick<TextMetrics, 'width'> },
  family: string
) {
  function width(fallback: string) {
    context.font = '23px ' + JSON.stringify(family) + ', ' + fallback
    return context.measureText(sample).width
  }
  const mono = width('monospace')
  return mono > 0 && mono === width('serif')
}

export function systemFontCandidates(
  items: FontFamilyOption[],
  pack: ReadonlyMap<string, unknown>,
  personal: ReadonlyMap<string, unknown>
) {
  return items.filter(
    ({ source, family }) =>
      source === 'local' && family !== 'Inter' && !pack.has(family) && !personal.has(family)
  )
}

/** Ask only when the language filter is enabled. Keep the large bundled
 * collection out of the scan, and publish one result instead of shifting
 * the list as the user navigates. Stop work on close or change of source. */
export function useSystemCyrillic(candidates: () => FontFamilyOption[] | null) {
  const supported = shallowRef<ReadonlySet<string>>(new Set())
  const checking = ref(false)
  const known = new Map<string, boolean>()
  watch(candidates, (items, _, cleanup) => {
    if (!items?.length) return
    const todo = items.filter((row) => !known.has(row.family))
    if (!todo.length) return
    const canvas = document.createElement('canvas').getContext('2d')
    if (!canvas) return
    checking.value = true
    let index = 0
    let frame = requestAnimationFrame(scan)
    function scan() {
      if (!canvas) return
      const start = performance.now()
      while (index < todo.length) {
        const { family } = todo[index++]
        known.set(family, hasSystemCyrillic(canvas, family))
        if (performance.now() - start > 4) break
      }
      if (index < todo.length) {
        frame = requestAnimationFrame(scan)
        return
      }
      supported.value = new Set([...known].filter(([, ok]) => ok).map(([name]) => name))
      checking.value = false
    }
    cleanup(() => {
      cancelAnimationFrame(frame)
      checking.value = false
    })
  })
  return { supported, checking }
}
