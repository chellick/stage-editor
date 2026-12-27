import { createOffscreenRenderer } from '@open-pencil/core/canvas'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { extractPageContext } from '@open-pencil/core/io'
import { presentedSlides } from '@open-pencil/scene-graph/slides'
import { randomHex } from '@open-pencil/std/random'

import { downloadBlob } from '@/app/document/io/browser'
import { pickBrowserSaveFile } from '@/app/document/io/capability'
import { ownEditorStore, type EditorStore } from '@/app/editor/active-store'

import notesRuntime from '../notes/render.js?raw'
import runtime from '../prototype/runtime.js?raw'
import { offlineAssets } from './assets'
import { capture } from './capture'
import moving from './moving.js?raw'
import player from './player.js?raw'
import type { OfflineOptions, OfflineSlide } from './schema'

import notesCSS from '../notes/notes.css?raw'
import protoCSS from '../prototype/runtime.css?raw'
import css from './player.css?raw'

export type { OfflineOptions } from './schema'

const HTML = 'text/html;charset=utf-8'

function startPage(name: string, nonce: string) {
  const title = name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; img-src blob:; media-src blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${title}</title><style>${css}
${protoCSS}
${notesCSS}</style></head>
<body>
<main id="stage"></main>
<aside id="notes" hidden><header><span id="heading"></span><button id="close">×</button></header><div class="stage-note-body" id="note"></div></aside>
<nav><button id="previous">‹</button><select id="picker"></select><button id="next">›</button>
<span class="rule"></span><button id="timer" hidden>Ⅱ</button><button id="memo" hidden>☷</button>
<button id="fullscreen"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="17" height="17"><path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/></svg></button></nav>
`
}

function slideData(slide: OfflineSlide) {
  // Emit and release each record separately. '<' can close a script tag even
  // inside a JSON string, so only its escaped representation enters the file.
  const data = JSON.stringify(slide).replaceAll('<', '\\u003c')
  return '<script type="application/json" class="slide-data">' + data + '</script>\n'
}

async function* documentParts(store: EditorStore, options: OfflineOptions) {
  const pageId = store.state.currentPageId
  const ids = presentedSlides(store.graph, pageId)
  if (!ids.length) throw new Error('No visible slides to export')
  const graph = extractPageContext(store.graph, pageId, ids, { shareTables: true })
  const nonce = randomHex(20)
  const assets = offlineAssets()
  const renderer = await createOffscreenRenderer(await getCanvasKit())
  if (!renderer) throw new Error('Could not render the presentation')
  try {
    yield startPage(store.state.documentName, nonce)
    for (const id of ids) {
      const slide = graph.getNode(id)
      if (!slide) continue
      await renderer.prepareForExport(graph, pageId, [id])
      yield slideData(
        await capture({ assets, renderer, graph, pageId, slide, ids }, !!options.includeNotes)
      )
      yield* assets.flush()
      renderer.invalidateAllPictures()
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve())
      })
    }
    const prototype = runtime.replace(
      'export default function mountPrototype',
      'function mountPrototype'
    )
    const notes = notesRuntime.replace(
      'export default function renderSpeakerNotes',
      'function renderSpeakerNotes'
    )
    yield (
      '<script nonce="' +
      nonce +
      '">' +
      notes +
      '\n;' +
      prototype +
      '\n;' +
      moving.replace('export default function movingStyle', 'function movingStyle') +
      '\n;' +
      player +
      '</script></body></html>'
    )
  } finally {
    renderer.destroy()
  }
}

/** Save a single local file. A streaming destination means even long clips only
 * need bounded encoding buffers, and cancellation never commits a partial deck. */
export async function exportOfflinePresentation(editor: EditorStore, options: OfflineOptions = {}) {
  const store = ownEditorStore(editor)
  const base = (store.state.documentName || 'Presentation')
    .replace(/\.(?:deck|pptx|html?)$/i, '')
    .replace(/[^\p{L}\p{N}_. -]/gu, '-')
  const filename = (base || 'Presentation') + '.html'
  const handle = await pickBrowserSaveFile({ suggestedName: filename })
  const parts = documentParts(store, options)
  if (!handle) {
    const chunks: BlobPart[] = []
    for await (const part of parts) chunks.push(new Blob([part]))
    downloadBlob(new Blob(chunks, { type: HTML }), filename, HTML)
    return
  }
  const stream = await handle.createWritable()
  try {
    for await (const part of parts) await stream.write(part)
    await stream.close()
  } catch (error) {
    await stream.abort().catch(() => undefined)
    throw error
  }
}
