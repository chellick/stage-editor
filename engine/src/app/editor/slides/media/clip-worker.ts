import { collectClip } from './chunks'

self.onmessage = async (event: MessageEvent<File>) => {
  try {
    const clip = await collectClip(event.data, (read) => self.postMessage(read, { transfer: [] }))
    self.postMessage(clip, { transfer: [clip.bytes.buffer] })
  } catch {
    self.postMessage(null, { transfer: [] })
  }
}
