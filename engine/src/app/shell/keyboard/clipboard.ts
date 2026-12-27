import { useEventListener } from '@vueuse/core'

import { extractImageFilesFromClipboard } from '@open-pencil/vue/canvas/drop'
import { hasDocumentTextSelection, isEditing } from '@open-pencil/vue/editor/keyboard'

import type { EditorStore } from '@/app/editor/active-store'
import { isDesignClipboardHTML } from '@/app/editor/clipboard/html'
import { getInMemoryClipboardHTML, matchingClipboardSnapshot } from '@/app/editor/clipboard/memory'
import {
  isFigmaSpecPaste,
  isLayerText,
  pasteClipboardHTML,
  pasteFigmaSpec,
  pasteLayerText,
  pastePoint
} from '@/app/editor/clipboard/paste/content'
import { pasteWebClipboard } from '@/app/editor/clipboard/paste/web'
import { executeClipboardCommand, pasteFromClipboard } from '@/app/editor/clipboard/system'
import { browserSystemClipboard } from '@/app/editor/clipboard/system/browser'
import { pasteSketchLayers, tauriSystemClipboard } from '@/app/editor/clipboard/system/tauri'
import type { SystemClipboard } from '@/app/editor/clipboard/system/types'
import { notificationMessages } from '@/app/i18n/notifications'
import { toast } from '@/app/shell/ui'
import { isTauri } from '@/app/tauri/env'

function cursorPosition(store: EditorStore) {
  const { cursorCanvasX: ccx, cursorCanvasY: ccy } = store.state
  return ccx != null && ccy != null ? { x: ccx, y: ccy } : undefined
}

export async function copyAndDeleteSelection(
  store: EditorStore,
  clipboard: SystemClipboard = browserSystemClipboard
): Promise<boolean> {
  try {
    return await executeClipboardCommand(store, 'cut', clipboard)
  } catch (error) {
    console.warn('Browser clipboard cut failed', error)
    return false
  }
}

/**
 * Cancels a middle-button release outside text fields. WebKitGTK pastes the primary selection when
 * the middle button is let go, which would drop it on the canvas as a text layer; the middle button
 * pans here, so only fields keep that paste.
 */
export function cancelPrimarySelectionPaste(event: PointerEvent) {
  if (event.button === 1 && !isEditing(event)) event.preventDefault()
}

// A native field, active text layer, plugin, floating dialog, or the presentation
// owns its own clipboard. A focused filmstrip row is part of the editor.
export function editorOwnsClipboard(store: Pick<EditorStore, 'state'>, e: Event): boolean {
  if (e.defaultPrevented || store.state.presentation || store.state.editingTextId || isEditing(e))
    return false
  return !e
    .composedPath()
    .some(
      (target) =>
        target instanceof HTMLElement &&
        target.matches(
          '[data-island], [role="dialog"], [role="alertdialog"], [role="textbox"], [data-slot="plugin-panel"]'
        )
    )
}

export function bindEditorClipboard(store: EditorStore) {
  // Some browser engines provide all formats even for Paste and Match Style.
  // Leave native key handling intact and use only the text of that paste.
  let plainPaste = false
  useEventListener(
    window,
    'keydown',
    (event) => {
      plainPaste =
        event.code === 'KeyV' &&
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        editorOwnsClipboard(store, event)
    },
    { capture: true }
  )
  useEventListener(window, 'keyup', () => {
    plainPaste = false
  })
  useEventListener(window, 'blur', () => {
    plainPaste = false
  })
  useEventListener(window, 'pointerup', cancelPrimarySelectionPaste, { capture: true })

  useEventListener(window, 'copy', (e: ClipboardEvent) => {
    if (
      !editorOwnsClipboard(store, e) ||
      hasDocumentTextSelection() ||
      !store.state.selectedIds.size
    )
      return
    e.preventDefault()
    if (isTauri()) {
      void tauriSystemClipboard.copy(store)
      return
    }
    void browserSystemClipboard.copy(store)
  })

  useEventListener(window, 'cut', (e: ClipboardEvent) => {
    if (
      !editorOwnsClipboard(store, e) ||
      hasDocumentTextSelection() ||
      !store.state.selectedIds.size
    )
      return
    e.preventDefault()
    void copyAndDeleteSelection(store, isTauri() ? tauriSystemClipboard : browserSystemClipboard)
  })

  useEventListener(window, 'paste', (e: ClipboardEvent) => {
    if (!editorOwnsClipboard(store, e)) return
    e.preventDefault()
    if (plainPaste) {
      plainPaste = false
      const text = e.clipboardData?.getData('text/plain')
      if (text) {
        const { x, y } = pastePoint(store, cursorPosition(store))
        void store.pasteText(text, x, y)
      }
      return
    }

    // The event's data is read now, as it is gone once the event ends.
    const pasted: PastedData = {
      cursorPos: cursorPosition(store),
      imageFiles: extractImageFilesFromClipboard(e),
      html: e.clipboardData?.getData('text/html') ?? '',
      text: e.clipboardData?.getData('text/plain') ?? ''
    }
    if (!isTauri()) {
      pasteEventData(store, pasted)
      return
    }
    // Layers copied in Sketch come with images of them, which the event holds, and the layers in
    // a type only the app reads, so the app looks for them first. Like our own layers, they keep
    // the position they were copied at.
    void pasteSketchLayers(store).then((done) => {
      if (!done) pasteEventData(store, pasted)
      return undefined
    })
  })
}

/** What a paste event held, read while it lasted. */
interface PastedData {
  cursorPos: ReturnType<typeof cursorPosition>
  imageFiles: File[]
  html: string
  text: string
}

/** Pastes what a paste event held: images, our layers, layer text, or text and web pages. */
function pasteEventData(store: EditorStore, pasted: PastedData) {
  const { cursorPos, imageFiles, html, text } = pasted
  // The raster accompanying a native design is its preview. Prefer editable
  // layers, including when a browser has normalized the HTML attributes.
  if (html && (isDesignClipboardHTML(html) || matchingClipboardSnapshot(html))) {
    const { graph, state } = store
    const { currentPageId, focusedSlideId, sceneVersion } = state
    void pasteClipboardHTML(store, html, undefined, { requireDesignData: true }).catch(() => {
      if (
        store.graph !== graph ||
        store.state.currentPageId !== currentPageId ||
        store.state.focusedSlideId !== focusedSlideId ||
        store.state.sceneVersion !== sceneVersion
      )
        return
      if (imageFiles.length) {
        const { x, y } = pastePoint(store, cursorPos)
        return store.placeImageFiles(imageFiles, x, y)
      }
      toast.error(notificationMessages.get().clipboardMissingDesignData)
      return undefined
    })
    return
  }
  if (imageFiles.length) {
    const { x, y } = pastePoint(store, cursorPos)
    void store.placeImageFiles(imageFiles, x, y)
    return
  }

  // Blocks copied from a Figma Spec paste as a spec of their Markdown, else as text.
  if (isFigmaSpecPaste({ html, text })) {
    const pageId = store.state.currentPageId
    void (async () => {
      if (await pasteFigmaSpec(store, { html, text }, cursorPos)) return
      // The text goes where the paste was made, never onto a page shown since.
      if (store.state.currentPageId !== pageId) return
      await pasteWebClipboard(store, { html, text }, cursorPos)
    })()
    return
  }

  if (isLayerText(text)) {
    void pasteLayerText(store, text, cursorPos)
    return
  }

  // Text and web pages from elsewhere paste as text, as in Figma, offering layers for HTML.
  if (html || text) {
    void pasteWebClipboard(store, { html, text }, cursorPos)
    return
  }

  // A file copied in Finder or Explorer reaches the webview as no data at all.
  if (isTauri()) {
    void pasteFromClipboard(store, undefined, tauriSystemClipboard)
    return
  }

  const memoryHTML = getInMemoryClipboardHTML()
  if (memoryHTML) {
    void pasteClipboardHTML(store, memoryHTML).catch(() =>
      toast.error(notificationMessages.get().clipboardMissingDesignData)
    )
  }
}
