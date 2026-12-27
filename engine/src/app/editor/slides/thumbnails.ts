import { onScopeDispose, shallowRef, watch, type ShallowRef } from 'vue'

import type { Editor } from '@open-pencil/core'
import { renderNodesToImage } from '@open-pencil/core/io/formats/raster'

/** The pixels a filmstrip picture is across: twice its width in a wide panel. */
const FILMSTRIP_WIDTH = 480
/** How long a slide rests after a change before its picture is drawn again. */
const REST_MS = 250

/**
 * Pictures of a deck's slides, `width` pixels across, each drawn again once the slide it shows
 * rests after a change.
 */
export function useSlideThumbnails(
  editor: Editor,
  { width = FILMSTRIP_WIDTH }: { width?: number } = {}
): {
  urls: ShallowRef<ReadonlyMap<string, string>>
  want: (id: string, wanted: boolean) => void
} {
  const urls = shallowRef<ReadonlyMap<string, string>>(new Map())
  const wanted = new Set<string>()
  const stale = new Set<string>()
  // A bounded cache keeps long-deck scrolling from pinning every old picture.
  const retired = new Set<string>()
  const maxRetired = Math.min(64, Math.max(4, Math.floor(16000000 / (width * width))))
  let timer: ReturnType<typeof setTimeout> | undefined
  let immediate = false
  let disposed = false
  let waitingForFonts = false

  function setURL(id: string, url: string | null): void {
    const next = new Map(urls.value)
    const previous = next.get(id)
    if (previous) URL.revokeObjectURL(previous)
    if (url) next.set(id, url)
    else next.delete(id)
    urls.value = next
  }

  function schedule(delay: number): void {
    // A scroll can enqueue many rows in one turn. Keep a pending draw
    // instead of postponing it until scrolling or editing stops.
    if (immediate || disposed) return
    immediate = delay === 0
    clearTimeout(timer)
    timer = setTimeout(drawNext, delay)
  }

  /** One slide a turn, so drawing a long deck never holds the page up. */
  function drawNext(): void {
    immediate = false
    // Encoding a full slide between words can block the next key. Keep the last
    // picture during an edit, while other slides and missing thumbnails still draw.
    const editing = editor.state.editingTextId
    const active = editing && editor.graph.closest(editing, (n) => n.type === 'SLIDE')?.id
    const id = [...stale].find(
      (slide) => wanted.has(slide) && (slide !== active || !urls.value.has(slide))
    )
    if (id === undefined) return
    const { renderer, graph } = editor
    if (!renderer) {
      schedule(REST_MS)
      return
    }
    // A canvas that just opened, such as the presentation's, draws text only once its fonts load.
    if (!renderer.fontsLoaded) {
      if (waitingForFonts) return
      waitingForFonts = true
      void renderer.whenFontsLoaded().then(() => {
        waitingForFonts = false
        if (!disposed) schedule(0)
        return undefined
      })
      return
    }
    stale.delete(id)
    const slide = graph.getNode(id)
    const pageId = graph.pageOf(id)
    if (slide && pageId && slide.width > 0 && slide.height > 0) {
      // Only a solid slide can safely use JPEG. A transparent slide keeps
      // its alpha, and a portrait frame cannot grow an unbounded bitmap.
      const opaque =
        slide.opacity === 1 &&
        slide.cornerRadius === 0 &&
        slide.fills.some(
          (fill) =>
            fill.visible && fill.type === 'SOLID' && fill.opacity === 1 && fill.color.a === 1
        )
      const preview = width <= FILMSTRIP_WIDTH
      const jpeg = preview && opaque
      const image = renderNodesToImage(renderer.ck, renderer, graph, pageId, [id], {
        scale: Math.min(width / slide.width, (2 * width) / slide.height),
        preview,
        format: jpeg ? 'JPG' : 'PNG',
        quality: jpeg ? 94 : 100,
        useAbsoluteBounds: true
      })
      setURL(
        id,
        image
          ? URL.createObjectURL(new Blob([image], { type: jpeg ? 'image/jpeg' : 'image/png' }))
          : null
      )
    }
    schedule(0)
  }

  function markStale(id: string): void {
    const slide = editor.graph.closest(id, (node) => node.type === 'SLIDE')
    if (!slide || (!wanted.has(slide.id) && !urls.value.has(slide.id))) return
    stale.add(slide.id)
    if (wanted.has(slide.id)) schedule(REST_MS)
  }

  function reset(): void {
    for (const url of urls.value.values()) URL.revokeObjectURL(url)
    urls.value = new Map()
    retired.clear()
    stale.clear()
    for (const id of wanted) stale.add(id)
    schedule(0)
  }

  const stops = [
    watch(
      () => editor.state.editingTextId,
      (_id, previous) => {
        if (previous && stale.size) schedule(0)
      }
    ),
    editor.onEditorEvent('node:created', (node) => markStale(node.id)),
    editor.onEditorEvent('node:updated', markStale),
    editor.onEditorEvent('node:reparented', (id, oldParentId) => {
      markStale(id)
      if (oldParentId) markStale(oldParentId)
    }),
    editor.onEditorEvent('node:reordered', markStale),
    editor.onEditorEvent('node:deleted', (id, parentId) => {
      retired.delete(id)
      stale.delete(id)
      if (urls.value.has(id)) setURL(id, null)
      if (parentId) markStale(parentId)
    }),
    editor.onEditorEvent('font:loaded', reset),
    editor.onEditorEvent('graph:replaced', reset)
  ]

  onScopeDispose(() => {
    disposed = true
    clearTimeout(timer)
    for (const stop of stops) stop()
    for (const url of urls.value.values()) URL.revokeObjectURL(url)
  })

  return {
    urls,
    want(id, isWanted) {
      if (!isWanted) {
        wanted.delete(id)
        if (urls.value.has(id)) retired.add(id)
        else stale.delete(id)
        if (retired.size > maxRetired) {
          const oldest = retired.values().next().value
          if (oldest) {
            retired.delete(oldest)
            stale.delete(oldest)
            setURL(oldest, null)
          }
        }
      } else if (!wanted.has(id)) {
        retired.delete(id)
        wanted.add(id)
        if (!urls.value.has(id)) stale.add(id)
        schedule(0)
      }
    }
  }
}
