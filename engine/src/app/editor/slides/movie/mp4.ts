/** ISO BMFF writer for AVC and AAC-LC. Media data is written in small chunks
 * as the encoders finish. A trailing movie index avoids holding all frames or
 * seeking backwards through the editor's atomic save stream. */
type Bytes = Uint8Array<ArrayBuffer>
const text = new TextEncoder()
const str = (value: string) => text.encode(value)
const zero = (length: number) => new Uint8Array(length)
const u16 = (value: number) => new Uint8Array([value >>> 8, value])
const u24 = (value: number) => new Uint8Array([value >>> 16, value >>> 8, value])
const u32 = (value: number) => new Uint8Array([value >>> 24, value >>> 16, value >>> 8, value])
function join(...parts: Bytes[]): Bytes {
  const result = zero(parts.reduce((sum, part) => sum + part.length, 0))
  let p = 0
  for (const part of parts) {
    result.set(part, p)
    p += part.length
  }
  return result
}
function box(name: string, ...parts: Bytes[]) {
  return join(u32(parts.reduce((sum, part) => sum + part.length, 8)), str(name), ...parts)
}
function full(name: string, flags: number, ...parts: Bytes[]) {
  return box(name, u32(flags), ...parts)
}
function words(values: number[]) {
  const data = zero(values.length * 4)
  const view = new DataView(data.buffer)
  for (let i = 0; i < values.length; i++) view.setUint32(i * 4, values[i])
  return data
}
function descriptor(tag: number, ...parts: Bytes[]) {
  const body = join(...parts)
  if (body.length >= 128) throw new Error('Unsupported AAC configuration')
  return join(new Uint8Array([tag, body.length]), body)
}

const matrix = words([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000])
const SCALE = 1000
export const SAMPLE_RATE = 48000
const AAC_RATE = 192000
export interface MovieFormat {
  width: number
  height: number
  fps: number
}
interface Packet {
  readonly byteLength: number
  readonly type: string
  readonly timestamp: number
  copyTo: (dest: Bytes) => void
}
type Header = AllowSharedBufferSource
export type WriteMovie = (bytes: Bytes) => Promise<void>

function avc(format: MovieFormat, config: Bytes) {
  return box(
    'avc1',
    zero(6),
    u16(1),
    zero(16),
    u16(format.width),
    u16(format.height),
    u32(72 << 16),
    u32(72 << 16),
    zero(4),
    u16(1),
    zero(32),
    u16(24),
    u16(65535),
    box('avcC', config)
  )
}
function aac(config: Bytes) {
  const decoder = descriptor(
    4,
    new Uint8Array([0x40, 0x15]),
    u24(8192),
    u32(AAC_RATE),
    u32(AAC_RATE),
    descriptor(5, config)
  )
  const es = descriptor(3, u16(2), zero(1), decoder, descriptor(6, new Uint8Array([2])))
  return box(
    'mp4a',
    zero(6),
    u16(1),
    zero(8),
    u16(2),
    u16(16),
    zero(4),
    u32(SAMPLE_RATE << 16),
    full('esds', 0, es)
  )
}
function table(offsets: number[]) {
  const data = zero(offsets.length * 8)
  const view = new DataView(data.buffer)
  for (let i = 0; i < offsets.length; i++) view.setBigUint64(8 * i, BigInt(offsets[i]))
  return full('co64', 0, u32(offsets.length), data)
}

class Track {
  readonly sizes: number[] = []
  readonly keys: number[] = []
  readonly offsets: number[] = []
  private config?: Bytes
  private stamp = -Infinity
  constructor(readonly video: boolean) {}
  append(packet: Packet, offset: number, header?: Header) {
    if (header) {
      const bytes = ArrayBuffer.isView(header)
        ? new Uint8Array(header.buffer, header.byteOffset, header.byteLength)
        : new Uint8Array(header)
      if (
        this.config &&
        (bytes.length !== this.config.length || bytes.some((v, i) => this.config?.[i] !== v))
      )
        throw new Error('Encoder changed format during export')
      this.config = bytes.slice()
    }
    if (packet.timestamp < this.stamp) throw new Error('Encoder returned reordered frames')
    this.stamp = packet.timestamp
    this.offsets.push(offset)
    this.sizes.push(packet.byteLength)
    if (this.video && packet.type === 'key') this.keys.push(this.sizes.length)
  }
  box(format: MovieFormat, duration: number) {
    const { video, sizes, keys, offsets } = this
    if (!sizes.length) throw new Error('The encoder produced no samples')
    if (video && !this.config) throw new Error('Missing AVC configuration')
    const rate = video ? format.fps : SAMPLE_RATE
    const delta = video ? 1 : 1024
    const entry = video
      ? avc(format, this.config ?? zero(0))
      : aac(this.config ?? new Uint8Array([0x11, 0x90]))
    const samples = box(
      'stbl',
      full('stsd', 0, u32(1), entry),
      full('stts', 0, u32(1), u32(sizes.length), u32(delta)),
      full('stsc', 0, words([1, 1, 1, 1])),
      full('stsz', 0, u32(0), u32(sizes.length), words(sizes)),
      table(offsets),
      video ? full('stss', 0, u32(keys.length), words(keys)) : zero(0)
    )
    const dinf = box('dinf', full('dref', 0, u32(1), full('url ', 1)))
    const minf = box(
      'minf',
      video ? full('vmhd', 1, zero(8)) : full('smhd', 0, zero(4)),
      dinf,
      samples
    )
    const handler = full(
      'hdlr',
      0,
      zero(4),
      str(video ? 'vide' : 'soun'),
      zero(12),
      str(video ? 'Video' : 'Audio'),
      zero(1)
    )
    const mdhd = full(
      'mdhd',
      0,
      zero(8),
      u32(rate),
      u32(sizes.length * delta),
      u16(0x55c4),
      zero(2)
    )
    const tkhd = full(
      'tkhd',
      7,
      zero(8),
      u32(video ? 1 : 2),
      zero(4),
      u32(duration),
      zero(12),
      u16(video ? 0 : 256),
      zero(2),
      matrix,
      u32(video ? format.width << 16 : 0),
      u32(video ? format.height << 16 : 0)
    )
    const trim = video
      ? zero(0)
      : box('edts', full('elst', 0, u32(1), u32(duration), u32(0), u32(0x10000)))
    return box('trak', tkhd, trim, box('mdia', mdhd, handler, minf))
  }
}

export function movieWriter(format: MovieFormat, write: WriteMovie) {
  const video = new Track(true)
  const audio = new Track(false)
  const ftyp = box('ftyp', str('isom'), u32(512), str('isomiso2avc1mp41'))
  let offset = ftyp.length
  let pending: Bytes[] = [ftyp]
  let size = ftyp.length
  function append(track: Track, packet: Packet, header?: Header) {
    track.append(packet, offset + 8, header)
    const data = zero(packet.byteLength + 8)
    data.set(u32(data.length))
    data.set(str('mdat'), 4)
    packet.copyTo(data.subarray(8))
    pending.push(data)
    offset += data.length
    size += data.length
  }
  async function drain(force = false) {
    if (!pending.length || (!force && size < 512 * 1024)) return
    const data = join(...pending)
    pending = []
    size = 0
    await write(data)
  }
  async function finish() {
    await drain(true)
    const duration = Math.round((video.sizes.length * SCALE) / format.fps)
    const header = full(
      'mvhd',
      0,
      zero(8),
      u32(SCALE),
      u32(duration),
      u32(0x10000),
      u16(256),
      zero(10),
      matrix,
      zero(24),
      u32(3)
    )
    await write(
      box(
        'moov',
        header,
        video.box(format, duration),
        audio.sizes.length ? audio.box(format, duration) : zero(0)
      )
    )
  }
  return {
    video: (packet: Packet, header?: Header) => append(video, packet, header),
    audio: (packet: Packet, header?: Header) => append(audio, packet, header),
    drain,
    finish
  }
}
