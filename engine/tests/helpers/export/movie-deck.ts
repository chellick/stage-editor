import { toUint8Array } from 'js-base64'

import { createDocumentGraph } from '@open-pencil/core'
import { exportFigFile } from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { computeImageHash, videoAssetKey } from '@open-pencil/scene-graph/images'
import {
  defaultLayerAnimation,
  defaultSlideMedia,
  slideRows,
  withSlideMedia
} from '@open-pencil/scene-graph/slides'

/** One trimmed, looping 1.5× video background, with a timed foreground layer. */
export async function makeMovieDeck(bytes: Uint8Array) {
  const graph = createDocumentGraph('slides', 'light')
  const [slide] = slideRows(graph, graph.getPages()[0].id).flat()
  const poster = toUint8Array(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
  )
  const imageHash = computeImageHash(poster)
  const videoHash = computeImageHash(bytes)
  graph.images.set(imageHash, poster)
  graph.images.set(videoAssetKey(videoHash), bytes)
  graph.updateNode(slide.id, {
    fills: [
      { ...colorToFill('#000000'), type: 'VIDEO', videoHash, imageHash, imageScaleMode: 'FILL' }
    ],
    pluginData: withSlideMedia(slide, {
      ...defaultSlideMedia(videoHash),
      mime: 'video/mp4',
      duration: 12,
      start: 1.5,
      end: 9.5,
      rate: 1.5,
      volume: 0.5,
      loop: true,
      autoplay: true,
      controls: false
    })
  })
  graph.createNode('RECTANGLE', slide.id, {
    x: 1400,
    y: 900,
    width: 280,
    height: 48,
    cornerRadius: 24,
    fills: [colorToFill('#ffffff')],
    animation: defaultLayerAnimation(0)
  })
  await initCodec()
  return exportFigFile(graph)
}
