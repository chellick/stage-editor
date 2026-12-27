import { expect, test } from 'bun:test'

import { computeImageHash } from '@open-pencil/scene-graph/images'

import { collectClip } from '@/app/editor/slides/media/chunks'
import { clipSource } from '@/app/editor/slides/media/playback'

const MiB = 1024 * 1024

test('chunked ingest reports the final partial block and uses the ordinary archive filename', async () => {
  const data = new Uint8Array(4 * MiB + 31)
  data[4 * MiB] = 5
  const completed: number[] = []
  const clip = await collectClip(new Blob([data]), (read) => completed.push(read))
  expect(completed).toEqual([4 * MiB, data.byteLength])
  expect(clip.hash).toBe(computeImageHash(data))
  expect(clip.bytes[4 * MiB]).toBe(5)
})

test('cancel interrupts a large read before the next block', async () => {
  const controller = new AbortController()
  let reads = 0
  const job = collectClip(
    new Blob([new Uint8Array(5 * MiB)]),
    () => {
      reads++
      controller.abort()
    },
    controller.signal
  )
  await expect(job).rejects.toHaveProperty('name', 'AbortError')
  expect(reads).toBe(1)
})

test('the trim ruler and player share a URL of just the selected asset in the archive', async () => {
  const archive = new Uint8Array(5 * MiB + 100).fill(9)
  const data = archive.subarray(97, 5 * MiB + 97)
  data[0] = 10
  data[data.length - 1] = 11
  const player = clipSource(data, 'video/mp4')
  const film = clipSource(data, 'video/mp4')
  try {
    expect(await player.ready).toEqual(await film.ready)
    player.release()
    player.release()
    const content = await (await fetch(await film.ready)).blob()
    expect(content.type).toBe('video/mp4')
    expect(content.size).toBe(data.length)
    const result = new Uint8Array(await content.arrayBuffer())
    expect([result[0], result[result.length - 1]]).toEqual([10, 11])
  } finally {
    player.release()
    film.release()
  }
})
