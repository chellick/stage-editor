import { createOffscreenRenderer } from '@open-pencil/core/canvas'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { extractPageContext } from '@open-pencil/core/io'
import { imageDataURL } from '@open-pencil/scene-graph/images'
import { randomHex } from '@open-pencil/std/random'
import { locale } from '@open-pencil/vue/i18n'

import { downloadBlob } from '@/app/document/io/browser'
import { pickBrowserSaveFile } from '@/app/document/io/capability'
import type { EditorStore } from '@/app/editor/active-store'
import { inspectPrototype, planPrototype } from '@/app/editor/slides/prototype/plan'
import css from '@/app/editor/slides/prototype/runtime.css?raw'
import runtime from '@/app/editor/slides/prototype/runtime.js?raw'
import { renderPrototype, type Snapshot } from '@/app/editor/slides/prototype/snapshot'

/** Only copy the connected screens. The offscreen snapshot may expand a scroll
 * frame while painting, so it must never share mutable nodes with the editor. */
export async function preview(store: EditorStore, id: string, signal: AbortSignal) {
  const page = store.state.currentPageId
  const live = inspectPrototype(store.graph)
  const first = store.graph.getNode(id)
  if (!first || store.graph.pageOf(id) !== page) throw new Error('Missing start screen')
  const ids = planPrototype(live, first).map((item) => item.node.id)
  const graph = extractPageContext(store.graph, page, ids, { shareTables: true })
  const source = inspectPrototype(graph)
  const start = graph.getNode(id)
  if (!start) throw new Error('Missing screen')
  const plan = planPrototype(source, start)
  const renderer = await createOffscreenRenderer(await getCanvasKit())
  if (!renderer) throw new Error('Renderer unavailable')
  try {
    signal.throwIfAborted()
    await renderer.prepareForExport(graph, page, ids)
    return await renderPrototype(source, plan, renderer, signal)
  } finally {
    renderer.destroy()
  }
}

export async function saveFlow(snapshot: Snapshot, name: string) {
  const filename =
    (name.replace(/\.fig$/i, '').replace(/[^\p{L}\p{N}_. -]/gu, '-') || 'Prototype') + '.html'
  const handle = await pickBrowserSaveFile({ suggestedName: filename })
  const nonce = randomHex(20)
  const data = JSON.stringify(snapshot.data).replaceAll('<', '\\u003c')
  const run = runtime.replace('export default function mountPrototype', 'function mountPrototype')
  const html: BlobPart[] = [
    '<!doctype html><html lang="' +
      (locale.get().startsWith('ru') ? 'ru' : 'en') +
      '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">`,
    '<title>Stage</title><style>body{margin:0;background:#19191b}main{position:fixed;inset:0;outline:0}' +
      css +
      '</style></head><body><main></main>',
    '<script nonce="' + nonce + '">' + run + '\n;const data=' + data + ';const images={};'
  ]
  for (const [hash, bytes] of snapshot.assets) {
    html.push('images["' + hash + '"]="' + imageDataURL(bytes) + '";\n')
  }
  html.push(
    'document.title=data.frames[data.start].name;mountPrototype(document.querySelector("main"),data,key=>images[key]).show(true);</script></body></html>'
  )
  const blob = new Blob(html, { type: 'text/html;charset=utf-8' })
  if (!handle) return downloadBlob(blob, filename, blob.type)
  const stream = await handle.createWritable()
  try {
    await stream.write(blob)
    await stream.close()
  } catch (error) {
    await stream.abort().catch(() => undefined)
    throw error
  }
}
