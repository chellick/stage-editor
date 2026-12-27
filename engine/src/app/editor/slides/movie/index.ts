import { shallowRef, type ShallowRef } from 'vue'

import { extractPageContext } from '@open-pencil/core/io'
import type { SceneGraph } from '@open-pencil/scene-graph'
import { presentedSlides } from '@open-pencil/scene-graph/slides'

import { downloadBlob } from '@/app/document/io/browser'
import { pickBrowserSaveFile } from '@/app/document/io/capability'
import { ownEditorStore, type EditorStore } from '@/app/editor/active-store'

import { moviePlan, type MovieOptions } from './schedule'

const states = new WeakMap<SceneGraph, ShallowRef<boolean>>()
export function movieDialog(store: EditorStore) {
  const prior = states.get(store.graph)
  if (prior) return prior
  const state = shallowRef(false)
  states.set(store.graph, state)
  return state
}
export function openMovieExport(store: EditorStore) {
  movieDialog(ownEditorStore(store)).value = true
}

/** Use the same atomic file stream as native document saves. Abort never
 * replaces a destination, even when frames have already been written. */
export async function exportMovie(
  editor: EditorStore,
  options: MovieOptions,
  signal: AbortSignal,
  progress: (value: number) => void
) {
  const store = ownEditorStore(editor)
  const base = (store.state.documentName || 'Presentation')
    .replace(/\.(?:deck|pptx|html?|mp4)$/i, '')
    .replace(/[^\p{L}\p{N}_. -]/gu, '-')
  const filename = (base || 'Presentation') + '.mp4'
  const page = store.state.currentPageId
  const source = store.graph
  const handle = await pickBrowserSaveFile({ suggestedName: filename })
  signal.throwIfAborted()
  const graph = extractPageContext(source, page, presentedSlides(source, page), {
    shareTables: true
  })
  const plan = moviePlan(graph, page, options)
  const { encodeMovie } = await import('./encode')
  const stream = await handle?.createWritable()
  const file: BlobPart[] = []
  try {
    await encodeMovie(
      graph,
      page,
      plan,
      options,
      async (bytes) => {
        signal.throwIfAborted()
        if (stream) await stream.write(bytes)
        else file.push(bytes)
      },
      signal,
      progress
    )
    signal.throwIfAborted()
    if (stream) await stream.close()
    else downloadBlob(new Blob(file, { type: 'video/mp4' }), filename, 'video/mp4')
    progress(1)
  } catch (error) {
    await stream?.abort().catch(() => undefined)
    throw error
  }
}
