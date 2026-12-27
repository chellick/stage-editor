import { sha1 } from '@noble/hashes/legacy.js'
import { bytesToHex } from '@noble/hashes/utils.js'

export interface ArchiveClip {
  bytes: Uint8Array<ArrayBuffer>
  hash: string
}

export const LARGE_CLIP_BYTES = 16 * 1024 * 1024

/** The hash is the standard Figma archive filename. Digest the same bounded
 * chunks that are copied into the final buffer rather than duplicating it. */
export async function collectClip(
  file: Blob,
  completed: (read: number) => void,
  signal?: AbortSignal
): Promise<ArchiveClip> {
  const block = signal ? 1024 * 1024 : 4 * 1024 * 1024
  signal?.throwIfAborted()
  const bytes = new Uint8Array(file.size)
  const digest = sha1.create()
  for (let at = 0; at < bytes.length; at += block) {
    signal?.throwIfAborted()
    const end = Math.min(at + block, bytes.length)
    const chunk = new Uint8Array(await file.slice(at, end).arrayBuffer())
    signal?.throwIfAborted()
    if (chunk.length !== end - at) throw new DOMException('Incomplete read', 'NotReadableError')
    digest.update(chunk)
    bytes.set(chunk, at)
    completed(end)
  }
  return { bytes, hash: bytesToHex(digest.digest()) }
}
