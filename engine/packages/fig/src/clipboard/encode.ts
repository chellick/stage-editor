import { deflateSync } from 'fflate'
import { encode, fromUint8Array } from 'js-base64'

import { getCompiledSchema, getSchemaBytes } from '@open-pencil/kiwi/fig/codec'
import type { NodeChange } from '@open-pencil/kiwi/fig/codec'
import { buildFigKiwi } from '@open-pencil/kiwi/fig/container'

import { clipBlobs } from './video'

/** What a clipboard payload is for: layers to paste, or Copy properties' look for Paste properties. */
export type FigmaClipboardAssetType = 'UNKNOWN' | 'STYLE_PROPERTIES'

/** Encode prepared node changes; runtime shaping and font loading belong to the caller. */
export function encodeFigmaClipboard(
  nodeChanges: NodeChange[],
  blobs: Uint8Array[],
  pasteID: number,
  assetType: FigmaClipboardAssetType = 'UNKNOWN',
  images?: ReadonlyMap<string, Uint8Array>
): string {
  const { data, stageClips } = clipBlobs(nodeChanges, blobs, images)
  const message = {
    type: 'NODE_CHANGES',
    sessionID: 0,
    ackID: 0,
    pasteID,
    pasteFileKey: 'openpencil',
    pasteAssetType: assetType,
    nodeChanges,
    blobs: data.map((bytes) => ({ bytes }))
  }
  const binary = buildFigKiwi(
    deflateSync(getSchemaBytes()),
    getCompiledSchema().encodeMessage(message)
  )
  const meta = encode(
    JSON.stringify({ fileKey: 'openpencil', pasteID, dataType: 'scene', stageClips })
  )
  return `<meta charset='utf-8'><span data-metadata="<!--(figmeta)${meta}(/figmeta)-->"></span><span data-buffer="<!--(figma)${fromUint8Array(binary)}(/figma)-->"></span>`
}
