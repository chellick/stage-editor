import { fromUint8Array } from 'js-base64'

import { computeImageHash } from '@open-pencil/scene-graph/images'

/** Keep base64 pieces short and divisible by three so concatenation adds no padding
 * in the middle of a file. One large video never needs a second full-size string. */
const CHUNK = 3 * 128 * 1024

export function offlineAssets() {
  const keys = new Map<string, number>()
  const pending: Array<{ id: number; mime: string; data: Uint8Array }> = []
  function add(data: Uint8Array, mime: string, hash?: string) {
    if (!/^(?:image|audio|video)\/[a-z0-9.+-]+$/i.test(mime))
      throw new TypeError('Invalid media type')
    const key = mime + ':' + (hash ?? computeImageHash(data))
    const existing = keys.get(key)
    if (existing !== undefined) return existing
    const id = keys.size
    keys.set(key, id)
    pending.push({ id, mime, data })
    return id
  }
  function* flush() {
    for (const { id, mime, data } of pending) {
      const count = Math.max(1, Math.ceil(data.length / CHUNK))
      for (let i = 0; i < count; i++) {
        const part = i ? '-' + i : ''
        const header = i ? '' : ' data-mime="' + mime + '" data-chunks="' + count + '"'
        const text = fromUint8Array(data.subarray(i * CHUNK, (i + 1) * CHUNK))
        yield (
          '<script type="application/octet-stream" id="a' +
          id +
          part +
          '"' +
          header +
          '>' +
          text +
          '</script>\n'
        )
      }
    }
    pending.length = 0
  }
  return { add, flush }
}
export type Assets = ReturnType<typeof offlineAssets>
