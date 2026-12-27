import { describe, expect, test } from 'bun:test'

import { toUint8Array } from 'js-base64'

import { offlineAssets } from '@/app/editor/slides/offline/assets'

describe('portable presentation assets', () => {
  test('each large attachment is emitted once as bounded, independently decodable parts', () => {
    const assets = offlineAssets()
    const bytes = Uint8Array.from({ length: 1_119_027 }, (_, index) => index % 251)
    const slice = bytes.subarray(40, -8)
    const id = assets.add(slice, 'audio/wav')
    expect(assets.add(slice.slice(), 'audio/wav')).toBe(id)
    const blocks = [...assets.flush()]
    expect(blocks).toHaveLength(3)
    let offset = 0
    for (const [index, html] of blocks.entries()) {
      expect(html.length).toBeLessThan(525000)
      expect(html).toContain('id="a' + id + (index ? '-' + index : '') + '"')
      if (index === 0) expect(html).toContain('data-chunks="3"')
      const decoded = toUint8Array(html.slice(html.indexOf('>') + 1, html.lastIndexOf('<')))
      expect(decoded).toEqual(slice.subarray(offset, offset + decoded.length))
      offset += decoded.length
    }
    expect(offset).toBe(slice.length)
    expect(assets.add(slice, 'audio/wav')).toBe(id)
    expect([...assets.flush()]).toHaveLength(0)
    expect(assets.add(slice, 'video/mp4')).not.toBe(id)
  })
  test('a malformed MIME type cannot inject a tag or attribute', () => {
    const assets = offlineAssets()
    expect(() => assets.add(new Uint8Array([0]), 'video/mp4"><script>')).toThrow(
      'Invalid media type'
    )
    expect([...assets.flush()]).toHaveLength(0)
  })
})
