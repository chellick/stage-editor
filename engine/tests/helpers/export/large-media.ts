import { existsSync } from 'node:fs'
import { open, readFile } from 'node:fs/promises'
import path from 'node:path'

import { createDocumentGraph, createEditor } from '@open-pencil/core'
import { exportFigFileStream } from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { computeImageHash } from '@open-pencil/scene-graph/images'
import { defaultSlideMedia } from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'
import { repoPath } from '@open-pencil/test-support/paths'

import { changePlayback, mediaSlide, placePreparedMedia } from '@/app/editor/slides/media/actions'

/** Fixture for the local desktop stress test. Stream one asset used by two layers. */
async function writeDeck(size: string, duration: number) {
  if (!['100', '500'].includes(size) || !Number.isFinite(duration) || duration < 3)
    throw new Error('Bad clip')
  const dir = repoPath('scratch/media/large')
  const destination = path.join(dir, 'test-' + size + '.deck')
  if (existsSync(destination)) return
  const bytes = await readFile(path.join(dir, 'clip-' + size + '.mp4'))
  const poster = await readFile(path.join(dir, 'poster.jpg'))
  const settings = { ...defaultSlideMedia(computeImageHash(bytes)), duration, mime: 'video/mp4' }
  const asset = { name: 'Clip', width: 1280, height: 720, poster, clip: { settings, bytes } }
  await initCodec()
  const editor = createEditor()
  try {
    editor.replaceGraph(createDocumentGraph('slides', 'light'))
    const slide = expectDefined(mediaSlide(editor))
    editor.focusSlide(slide.id)
    placePreparedMedia(editor, slide, [asset, asset])
    const [first] = editor.graph.getChildren(slide.id)
    editor.graph.updateNode(first.id, { name: 'Renamed' })
    changePlayback(editor, first.id, { start: 1, end: 3, loop: true })
    const stream = await exportFigFileStream(editor.graph, {
      pageId: editor.state.currentPageId,
      documentName: 'test'
    })
    const file = await open(destination, 'wx')
    try {
      await stream.pipeTo(
        new WritableStream({
          async write(chunk) {
            await file.writeFile(chunk)
          }
        })
      )
    } finally {
      await file.close()
    }
  } finally {
    editor.dispose()
  }
}
await writeDeck(process.argv[2], Number(process.argv[3]))
