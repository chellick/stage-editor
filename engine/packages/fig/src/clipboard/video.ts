import { bytesToHex } from '@noble/hashes/utils.js'

import type { NodeChange } from '@open-pencil/kiwi/fig/codec'
import { computeImageHash, videoAssetKey } from '@open-pencil/scene-graph/images'

// The native Video record has only a hash and an optional server URL. Never
// synthesize/follow a URL. An optional list of additional blob indexes lets a
// second local editor recover small clips without bloating a large copy. The
// active editor's memory clipboard keeps every original, regardless of size.
const VIDEO_CLIPBOARD_BYTES = 16 * 1024 * 1024
export const CLIPBOARD_CLIPS = 64

function references(changes: readonly NodeChange[]) {
  const keys = new Set<string>()
  for (const node of changes) {
    for (const paint of node.fillPaints ?? []) {
      const value = paint.video?.hash
      if (!value) continue
      const hash = typeof value === 'string' ? value.toLowerCase() : bytesToHex(value)
      if (/^[0-9a-f]{40}$/.test(hash)) keys.add(videoAssetKey(hash))
    }
  }
  return keys
}

export function clipBlobs(
  changes: readonly NodeChange[],
  blobs: readonly Uint8Array[],
  images?: ReadonlyMap<string, Uint8Array>
) {
  const clips: number[] = []
  const data = [...blobs]
  if (!images) return { data }
  let size = 0
  for (const key of references(changes)) {
    const bytes = images.get(key)
    if (!bytes || size + bytes.length > VIDEO_CLIPBOARD_BYTES) continue
    clips.push(data.length)
    data.push(bytes)
    size += bytes.length
    if (clips.length === CLIPBOARD_CLIPS) break
  }
  return { data, stageClips: clips.length ? clips : undefined }
}

export function attachedClips(
  changes: readonly NodeChange[],
  blobs: readonly Uint8Array[],
  indexes: readonly number[]
) {
  const wanted = references(changes)
  const clips = new Map<string, Uint8Array>()
  let size = 0
  for (const index of new Set(indexes)) {
    const bytes = blobs[index]
    if (!bytes?.length || size + bytes.length > VIDEO_CLIPBOARD_BYTES) continue
    size += bytes.length
    const key = videoAssetKey(computeImageHash(bytes))
    if (wanted.has(key)) clips.set(key, bytes)
  }
  return clips
}
