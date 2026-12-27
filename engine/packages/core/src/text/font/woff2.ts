import type { Woff2Codec } from 'woff2-codec'

/** `wOF2`, the signature a WOFF2 file starts with. */
const WOFF2_SIGNATURE = 0x774f4632

export function isWOFF2(data: ArrayBuffer): boolean {
  return data.byteLength >= 4 && new DataView(data).getUint32(0) === WOFF2_SIGNATURE
}

let decoder: Promise<Woff2Codec> | undefined

// Keep the WASM instance shared across faces. The static bindings work under the
// desktop script policy, including when a web font is chosen in the inspector.
async function loadDecoder() {
  const { createWoff2Codec } = await import('woff2-codec')
  return createWoff2Codec({ maxInputBytes: 64 * 1024 * 1024, maxOutputBytes: 64 * 1024 * 1024 })
}

/**
 * The font as an sfnt (TrueType or OpenType) file. CanvasKit draws WOFF2, but HarfBuzz, the PDF
 * exporter, and the font table readers need the tables themselves, so a WOFF2 font is decompressed
 * with Google's reference decoder, loaded only when one arrives. Other files stay as they are.
 */
export async function sfntFont(data: ArrayBuffer): Promise<ArrayBuffer> {
  if (!isWOFF2(data)) return data
  const pending = (decoder ??= loadDecoder())
  try {
    const codec = await pending
    return codec.decode(new Uint8Array(data)).data.buffer
  } catch (error) {
    // A failed load or a trapped instance must not poison later font choices.
    if (decoder === pending) decoder = undefined
    throw error
  }
}
