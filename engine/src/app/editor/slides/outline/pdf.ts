import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

import type { Editor, SlideLayout } from '@open-pencil/core'
import { BLACK } from '@open-pencil/scene-graph/constants'
import { computeImageHash } from '@open-pencil/scene-graph/images'
import { slideSettings } from '@open-pencil/scene-graph/slides'

import {
  pageLines,
  visibleLines,
  textInkFilter,
  preparePageText,
  placePageText,
  type PageLine
} from './pdf-layers'

GlobalWorkerOptions.workerSrc = worker
const asset = (dir: string) => new URL('/pdf/' + dir + '/', location.href).href

export async function readPDF(file: File) {
  if (file.size > 128 * 1024 * 1024) throw RangeError('PDF')
  const task = getDocument({
    data: await file.arrayBuffer(),
    standardFontDataUrl: asset('standard_fonts'),
    cMapUrl: asset('cmaps'),
    cMapPacked: true,
    wasmUrl: asset('wasm'),
    useWorkerFetch: true,
    maxImageSize: 64 * 1024 * 1024,
    enableXfa: false,
    fontExtraProperties: true,
    stopAtErrors: false
  })
  try {
    return await task.promise
  } catch (error) {
    await task.destroy()
    throw error
  }
}
export async function extractPDF(file: File) {
  const pdf = await readPDF(file)
  const pages: string[] = []
  try {
    if (pdf.numPages > 250) throw RangeError('PDF')
    let length = 0
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      const content = await page.getTextContent()
      const text = content.items
        .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
        .join('')
        .trim()
      page.cleanup()
      if (text) pages.push(text)
      length += text.length
      if (length > 500000) throw RangeError('PDF')
    }
    return pages.join('\n\n')
  } finally {
    await pdf.loadingTask.destroy()
  }
}
export async function picture(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  side: number,
  signal?: AbortSignal,
  editable = false
) {
  signal?.throwIfAborted()
  const page = await pdf.getPage(pageNumber)
  const normal = page.getViewport({ scale: 1 })
  const scale = side / Math.max(normal.width, normal.height)
  if (!Number.isFinite(scale) || scale <= 0) throw RangeError('Invalid PDF page')
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor(viewport.width))
  canvas.height = Math.max(1, Math.floor(viewport.height))
  const scratch = document.createElement('canvas')
  const ink = document.createElement('canvas')
  let pending: ReturnType<typeof page.render> | undefined
  const cancel = () => pending?.cancel()
  async function draw(target: HTMLCanvasElement, remove: PageLine[] = []) {
    signal?.throwIfAborted()
    const skip = new Set(remove.flatMap((l) => l.ops))
    pending = page.render({
      canvas: target,
      viewport,
      background: 'white',
      operationsFilter: skip.size ? (i) => !skip.has(i) : undefined
    })
    await pending.promise
    signal?.throwIfAborted()
  }
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    await draw(canvas)
    let paper = canvas
    let lines: PageLine[] = []
    if (editable)
      try {
        const eligible = await pageLines(page, viewport)
        if (eligible.length) {
          scratch.width = canvas.width
          scratch.height = canvas.height
          await draw(scratch, eligible)
          ink.width = canvas.width
          ink.height = canvas.height
          // Instantiate explicitly. PDF.js otherwise asks for an opaque context.
          const context = ink.getContext('2d', { alpha: true, willReadFrequently: true })
          if (!context) throw Error('Missing transparent context')
          const operationsFilter = await textInkFilter(page)
          signal?.throwIfAborted()
          pending = page.render({
            canvas: ink,
            canvasContext: context,
            viewport,
            background: 'rgba(0,0,0,0)',
            operationsFilter
          })
          await pending.promise
          signal?.throwIfAborted()
          const valid = visibleLines(eligible, canvas, scratch, ink)
          ink.width = 0
          if (valid.length > 0) {
            if (valid.length !== eligible.length) await draw(scratch, valid)
            await preparePageText(valid, signal)
            lines = valid
            paper = scratch
          }
        }
      } catch {
        signal?.throwIfAborted()
      }
    signal?.throwIfAborted()
    const blob = await new Promise<Blob>((resolve, reject) =>
      paper.toBlob((blob) => (blob ? resolve(blob) : reject(Error('PDF'))), 'image/png')
    )
    return { blob, width: canvas.width, height: canvas.height, lines }
  } finally {
    canvas.width = 0
    scratch.width = 0
    ink.width = 0
    page.cleanup()
    signal?.removeEventListener('abort', cancel)
  }
}
export async function importPDF(
  editor: Editor,
  pdf: PDFDocumentProxy,
  pages: number[],
  fileName: string,
  progress: (value: number) => void,
  signal: AbortSignal,
  editable = false
) {
  const graph = editor.graph
  const pageId = editor.state.currentPageId
  const selected = editor.state.focusedSlideId
  const layouts: SlideLayout[] = []
  let total = 0
  if (!pages.length || pages.length > 120) return false
  for (const number of pages) {
    const { blob, width, height, lines } = await picture(pdf, number, 2160, signal, editable)
    total += blob.size
    if (total > 480 * 1024 * 1024) throw RangeError('PDF')
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const imageHash = computeImageHash(bytes)
    layouts.push({
      background: '#FFFFFF',
      layers: [],
      instantiate: (graph, slide) => {
        if (!graph.images.has(imageHash)) graph.images.set(imageHash, bytes)
        const fit = Math.min(slide.width / width, slide.height / height)
        const x = (slide.width - width * fit) / 2,
          y = (slide.height - height * fit) / 2
        graph.createNode('RECTANGLE', slide.id, {
          x,
          y,
          width: width * fit,
          height: height * fit,
          name: fileName + ' · ' + number,
          fills: [
            {
              type: 'IMAGE',
              imageHash,
              imageScaleMode: 'FIT',
              color: BLACK,
              opacity: 1,
              visible: true
            }
          ]
        })
        for (const row of lines) placePageText(graph, slide, row, x, y, fit)
      }
    })
    progress(layouts.length)
  }
  signal.throwIfAborted()
  if (
    graph !== editor.graph ||
    pageId !== editor.state.currentPageId ||
    editor.state.focusedSlideId !== selected ||
    editor.state.presentation
  )
    return false
  const node = selected ? graph.getNode(selected) : undefined
  const reuse =
    node &&
    !node.locked &&
    !node.childIds.length &&
    node.fills.every((f) => f.type === 'SOLID') &&
    !slideSettings(node)?.notes
      ? node.id
      : undefined
  const added = editor.addSlideLayouts(layouts, reuse)
  editor.requestRender()
  return added.length > 0
}
