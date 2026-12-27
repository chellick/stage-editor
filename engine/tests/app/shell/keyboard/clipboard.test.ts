import { afterAll, beforeAll, describe, expect, test } from 'bun:test'

import { Window } from 'happy-dom'

import {
  cancelPrimarySelectionPaste,
  copyAndDeleteSelection,
  editorOwnsClipboard
} from '@/app/shell/keyboard/clipboard'

function storeWithCopyResult(result: Promise<void>) {
  let deleted = false
  return {
    clipboard: {
      copy: async () => {
        await result
        return true
      },
      paste: async () => 'unavailable' as const
    },
    store: {
      graph: {},
      state: { selectedIds: new Set<string>(), currentPageId: 'a', focusedSlideId: 'one' },
      deleteSelected: () => {
        deleted = true
      }
    },
    wasDeleted: () => deleted
  }
}

describe('browser keyboard clipboard cut', () => {
  test('deletes only after clipboard data is written', async () => {
    const { store, clipboard, wasDeleted } = storeWithCopyResult(Promise.resolve())
    expect(await copyAndDeleteSelection(store as never, clipboard)).toBe(true)
    expect(wasDeleted()).toBe(true)
  })

  test('switching tabs or the active slide during a pending cut never deletes a later selection', async () => {
    for (const kind of ['graph', 'focus', 'page']) {
      let resolve: () => void = () => undefined
      const pending = new Promise<void>((end) => {
        resolve = end
      })
      const { store, clipboard, wasDeleted } = storeWithCopyResult(pending)
      store.state.selectedIds.add('same-id')
      const result = copyAndDeleteSelection(store as never, clipboard)
      if (kind === 'graph') store.graph = {}
      if (kind === 'focus') store.state.focusedSlideId = 'two'
      if (kind === 'page') store.state.currentPageId = 'b'
      resolve()
      expect(await result).toBe(false)
      expect(wasDeleted()).toBe(false)
    }
  })

  test('preserves selection when clipboard serialization fails', async () => {
    const { store, clipboard, wasDeleted } = storeWithCopyResult(
      Promise.reject(new Error('copy failed'))
    )
    expect(await copyAndDeleteSelection(store as never, clipboard)).toBe(false)
    expect(wasDeleted()).toBe(false)
  })
})

/** The element classes `isEditing` checks, from a happy-dom window, put back after the suite. */
const DOM_GLOBALS = ['HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement'] as const
const saved = new Map<string, PropertyDescriptor | undefined>()
let dom: Window

beforeAll(() => {
  dom = new Window()
  for (const name of DOM_GLOBALS) {
    saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name))
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value: Reflect.get(dom, name)
    })
  }
})

afterAll(async () => {
  for (const [name, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor)
    else Reflect.deleteProperty(globalThis, name)
  }
  await dom.happyDOM.close()
})

/** Releases `button` over a new element of `tag`, returning whether the release was cancelled. */
function release(tag: string, button: number): boolean {
  const target = dom.document.createElement(tag)
  dom.document.body.append(target)
  target.addEventListener('pointerup', (event) => cancelPrimarySelectionPaste(event as never))
  const event = new dom.PointerEvent('pointerup', { button, bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  target.remove()
  return event.defaultPrevented
}

describe('middle-button release', () => {
  test('is cancelled over the canvas, so the primary selection is not pasted', () => {
    expect(release('canvas', 1)).toBe(true)
  })

  test('keeps its paste in text fields', () => {
    expect(release('input', 1)).toBe(false)
    expect(release('textarea', 1)).toBe(false)
  })

  test('leaves other buttons alone', () => {
    expect(release('canvas', 0)).toBe(false)
    expect(release('canvas', 2)).toBe(false)
  })
})

describe('clipboard focus', () => {
  function owns(
    tag: string,
    role: string,
    options: { editingTextId?: string; presentation?: boolean; prevented?: boolean } = {}
  ) {
    const target = dom.document.createElement(tag)
    const parent = dom.document.createElement('div')
    parent.setAttribute('role', role)
    parent.append(target)
    dom.document.body.append(parent)
    let result = false
    target.addEventListener('paste', (event) => {
      if (options.prevented) event.preventDefault()
      result = editorOwnsClipboard({ state: options } as never, event as never)
    })
    target.dispatchEvent(new dom.Event('paste', { cancelable: true, bubbles: true }))
    parent.remove()
    return result
  }
  test('filmstrip and canvas receive clipboard events', () => {
    expect(owns('div', 'treeitem')).toBe(true)
    expect(owns('canvas', 'application')).toBe(true)
  })
  test('notes, comments, plugin panels, text selections and presentations retain clipboard focus', () => {
    expect(owns('textarea', 'treeitem')).toBe(false)
    expect(owns('input', 'application')).toBe(false)
    expect(owns('button', 'dialog')).toBe(false)
    expect(owns('span', 'textbox')).toBe(false)
    expect(owns('canvas', 'application', { editingTextId: 'x' })).toBe(false)
    expect(owns('canvas', 'application', { presentation: true })).toBe(false)
    expect(owns('canvas', 'application', { prevented: true })).toBe(false)
  })
})
