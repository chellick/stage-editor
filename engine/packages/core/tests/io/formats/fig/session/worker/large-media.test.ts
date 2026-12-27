import { expect, test } from 'bun:test'

import {
  exportFigFile,
  exportFigFileStream,
  populateFigPage
} from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { SceneGraph } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { videoAssetKey } from '@open-pencil/scene-graph/images'
import { expectDefined } from '@open-pencil/test-support/assert'

import { parseFigFileViaWorker } from '#core/io/formats/fig/read'
import {
  canUseFigPopulationWorker,
  releaseFigPopulationWorker
} from '#core/kiwi/fig/population/client'

const MiB = 1024 * 1024

test('a large video has one archive backing both saved copies and lazy pages', async () => {
  await initCodec()
  const source = new SceneGraph()
  const videoHash = '1'.repeat(40)
  const key = videoAssetKey(videoHash)
  const clip = new Uint8Array(32 * MiB)
  clip[0] = 100
  clip[clip.length - 1] = 211
  source.images.set(key, clip)
  for (const page of [source.getPages()[0], source.addPage('Later')]) {
    source.createNode('RECTANGLE', page.id, {
      name: 'Movie',
      fills: [{ ...colorToFill('#444444'), type: 'VIDEO', videoHash, imageScaleMode: 'FILL' }]
    })
  }
  const bytes = await exportFigFile(source)
  const opened = await parseFigFileViaWorker(bytes.slice().buffer, { populate: 'first-page' })
  try {
    expect(canUseFigPopulationWorker(opened)).toBe(false)
    const media = expectDefined(opened.images.get(key))
    expect(media.buffer.byteLength).toBe(bytes.byteLength)
    expect(media.byteLength).toBe(clip.byteLength)
    const [page, later] = opened.getPages()
    expect(opened.getChildren(later.id)).toHaveLength(0)
    for (const edit of [false, true]) {
      if (edit) opened.updateNode(opened.getChildren(page.id)[0].id, { name: 'Renamed' })
      let shared = 0
      const stream = await exportFigFileStream(opened)
      await stream.pipeTo(
        new WritableStream<Uint8Array>({
          write(piece) {
            expect(piece.length).toBeLessThanOrEqual(MiB)
            if (piece.buffer === media.buffer) shared += piece.length
          }
        })
      )
      expect(shared).toBeGreaterThanOrEqual(media.byteLength)
      expect(shared).toBeLessThan(media.byteLength + MiB)
    }
    expect(populateFigPage(opened, later.id)).toBe(true)
    expect(opened.getChildren(later.id)[0].fills[0].videoHash).toBe(videoHash)
    expect(opened.getChildren(page.id)[0].name).toBe('Renamed')
    expect(opened.images.get(key)).toBe(media)
    expect([media[0], media[media.length - 1]]).toEqual([100, 211])
  } finally {
    releaseFigPopulationWorker(opened)
  }
}, 20000)
