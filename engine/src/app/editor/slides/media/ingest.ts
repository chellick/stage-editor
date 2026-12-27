import { shallowRef, type ShallowRef } from 'vue'

import type { Editor } from '@open-pencil/core'
import { createDeferred } from '@open-pencil/std/async'
import { abortReason } from '@open-pencil/std/timing'

import { type ArchiveClip, collectClip, LARGE_CLIP_BYTES } from './chunks'
import { mediaType, prepareMedia } from './files'

interface Transfer {
  name: string
  percent: number
  cancel: () => void
}

const active = new WeakMap<Editor, ShallowRef<Transfer | null>>()
export function mediaProgress(editor: Editor) {
  let progress = active.get(editor)
  if (!progress) {
    progress = shallowRef<Transfer | null>(null)
    active.set(editor, progress)
  }
  return progress
}

async function ingest(
  file: File,
  completed: (read: number) => void,
  signal: AbortSignal
): Promise<ArchiveClip> {
  signal.throwIfAborted()
  let worker: Worker
  try {
    worker = new Worker(new URL('./clip-worker.js', import.meta.url), { type: 'module' })
  } catch {
    return collectClip(file, completed, signal)
  }
  const transfer = createDeferred<ArchiveClip>()
  const cancel = () => transfer.reject(abortReason(signal))
  signal.addEventListener('abort', cancel, { once: true })
  try {
    worker.onmessage = (event: MessageEvent<number | ArchiveClip | null>) => {
      if (typeof event.data === 'number') completed(event.data)
      else if (event.data) transfer.resolve(event.data)
      else transfer.reject(new DOMException('Incomplete read', 'NotReadableError'))
    }
    worker.onerror = (error) => {
      error.preventDefault()
      transfer.reject(new Error(error.message))
    }
    worker.postMessage(file, [])
    return await transfer.promise
  } finally {
    signal.removeEventListener('abort', cancel)
    worker.terminate()
  }
}

/** A batch is applied only once all its files are ready. Cancel leaves the
 * previous selection, layers, history and existing media intact. */
export async function importAsset(editor: Editor, file: File) {
  if (file.size < LARGE_CLIP_BYTES || !mediaType(file)) return prepareMedia(file)
  const progress = mediaProgress(editor)
  progress.value?.cancel()
  const controller = new AbortController()
  const cancel = () => controller.abort()
  const completed = (read: number) => {
    if (!controller.signal.aborted)
      progress.value = { name: file.name, percent: Math.floor((100 * read) / file.size), cancel }
  }
  completed(0)
  try {
    return await prepareMedia(
      file,
      () => ingest(file, completed, controller.signal),
      controller.signal
    )
  } catch (error) {
    if (controller.signal.aborted) return null
    throw error
  } finally {
    if (progress.value?.cancel === cancel) progress.value = null
  }
}
