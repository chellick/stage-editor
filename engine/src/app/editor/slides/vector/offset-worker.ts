import CanvasKitInit from '@open-pencil/canvaskit'
import wasm from '@open-pencil/canvaskit/dist/canvaskit.wasm?url'
import {
  offsetVector,
  type OffsetContour,
  type VectorOffset
} from '@open-pencil/core/vector/offset'

interface Job {
  contours: OffsetContour[][]
  options: VectorOffset
}

/** Skia simplifies an entire connected band synchronously. In a worker, closing
 * the dialog or changing the distance can stop even a pathological intersection. */
self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    const ck = await CanvasKitInit({ locateFile: () => wasm })
    const results = data.contours.map((parts) => offsetVector(ck, parts, data.options))
    self.postMessage(results, { transfer: [] })
  } catch {
    self.postMessage(null, { transfer: [] })
  }
}
