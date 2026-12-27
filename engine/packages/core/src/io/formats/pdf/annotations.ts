import { bytesToHex } from '@noble/hashes/utils.js'

import type { PDFLink, PDFLinkPage } from './links'

/**
 * CanvasKit's PDF writer exposes the drawing canvas but no link API. This small
 * incremental revision only handles the classic PDF 1.4 xref table emitted by
 * our own Skia writer. It never parses a supplied PDF or decodes image streams.
 * The original embedded fonts, images, drawing commands and metadata are kept.
 */
const latin = new TextDecoder('latin1')
const encoder = new TextEncoder()
const text = (value: string) => encoder.encode(value)

interface SkiaObject {
  id: number
  body: string
  bytes: Uint8Array
}
interface Index {
  offset: number
  size: number
  root: number
  info?: number
  read: (id: number) => SkiaObject | undefined
}

function dictionaryReader(data: Uint8Array, table: string[], end: number) {
  const offsets = table.map((row) => (row.endsWith('n') ? Number(row.slice(0, 10)) : 0))
  const sorted = offsets.filter((offset) => offset > 0).sort((a, b) => a - b)
  const ends = new Map(sorted.map((start, i) => [start, sorted[i + 1] ?? end]))
  return (id: number) => {
    const offset = offsets[id]
    const stop = ends.get(offset)
    if (!offset || !stop) return
    const bytes = data.subarray(offset, stop)
    const body = latin.decode(bytes)
    if (!body.startsWith(id + ' 0 obj')) return
    return { id, body, bytes }
  }
}

function skiaIndex(data: Uint8Array): Index | undefined {
  const tail = latin.decode(data.subarray(-128))
  const offset = Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(tail)?.[1])
  if (!offset || offset >= data.length) return
  const xref = latin.decode(data.subarray(offset)).split(/\r?\n/)
  const size = Number(/^0 (\d+)/.exec(xref[1])?.[1])
  if (xref[0] !== 'xref' || !size || xref[size + 2] !== 'trailer') return
  const trailer = xref.slice(size + 3).join(' ')
  const root = Number(/\/Root (\d+) 0 R/.exec(trailer)?.[1])
  const info = Number(/\/Info (\d+) 0 R/.exec(trailer)?.[1])
  if (!root || size !== Number(/\/Size (\d+)/.exec(trailer)?.[1])) return
  const rows = xref.slice(2, size + 2).map((row) => row.trimEnd())
  return { offset, size, root, info, read: dictionaryReader(data, rows, offset) }
}

/** Object numbers need not follow slide order. Walk the /Kids trees instead. */
function pageTree(index: Index) {
  const pages: SkiaObject[] = []
  const root = index.read(index.root)
  if (!root) return pages
  const visited = new Set<number>()
  function visit(id: number) {
    if (visited.has(id)) return
    visited.add(id)
    const object = index.read(id)
    if (!object) return
    if (/\/Type \/Page\b/.test(object.body)) {
      pages.push(object)
      return
    }
    const children = /\/Kids\s*\[([^\]]*)\]/.exec(object.body)?.[1]
    if (children) for (const match of children.matchAll(/(\d+) 0 R/g)) visit(Number(match[1]))
  }
  visit(Number(/\/Pages (\d+) 0 R/.exec(root.body)?.[1]))
  return pages
}

/** Use PDF hex strings so URLs containing parentheses or other delimiters
 * remain data. All generated dictionaries and cross-reference rows are ASCII. */
function uriString(url: string) {
  const bytes = encoder.encode(url)
  return '<' + bytesToHex(bytes) + '>'
}

function annotation(link: PDFLink, destinations: Map<string, number>) {
  const { target, rect } = link
  const reference = 'slide' in target ? destinations.get(target.slide) : undefined
  let action: string
  if (reference) action = '/Dest [' + reference + ' 0 R /Fit]'
  else if ('url' in target) action = '/A <</S /URI /URI ' + uriString(target.url) + '>>'
  else return
  if (!rect.every(Number.isFinite)) return
  const coordinates = rect.map((n) => Number(n.toFixed(4))).join(' ')
  return (
    '<</Type /Annot /Subtype /Link /Rect [' + coordinates + '] /Border [0 0 0] ' + action + '>>'
  )
}

function revisionTable(changes: Map<number, number>) {
  const numbers = [...changes.keys()].sort((a, b) => a - b)
  const lines = ['xref', '0 1', '0000000000 65535 f ']
  let begin = 0
  while (begin < numbers.length) {
    let end = begin + 1
    while (end < numbers.length && numbers[end] === numbers[end - 1] + 1) end++
    lines.push(numbers[begin] + ' ' + (end - begin))
    for (let i = begin; i < end; i++)
      lines.push(String(changes.get(numbers[i])).padStart(10, '0') + ' 00000 n ')
    begin = end
  }
  return lines.join('\n') + '\n'
}

function revision(data: Uint8Array, index: Index) {
  const pieces: Uint8Array[] = [data, text('\n')]
  const offsets = new Map<number, number>()
  let size = index.size
  let offset = data.length + 1
  function write(bytes: Uint8Array) {
    pieces.push(bytes)
    offset += bytes.length
  }
  function add(object: string) {
    const id = size++
    offsets.set(id, offset)
    write(text(id + ' 0 obj\n' + object + '\nendobj\n'))
    return id + ' 0 R'
  }
  function update(page: SkiaObject, refs: string[]) {
    const end = page.body.lastIndexOf('>>')
    if (!refs.length || end === -1 || page.body.includes('/Annots')) return
    offsets.set(page.id, offset)
    write(page.bytes.subarray(0, end))
    write(text('\n/Annots [' + refs.join(' ') + ']>>\nendobj\n'))
  }
  function finish() {
    if (!offsets.size) return data
    const xref = offset
    write(text(revisionTable(offsets)))
    const info = index.info ? ' /Info ' + index.info + ' 0 R' : ''
    write(
      text(
        'trailer\n<</Size ' +
          size +
          ' /Root ' +
          index.root +
          ' 0 R' +
          info +
          ' /Prev ' +
          index.offset +
          '>>\nstartxref\n' +
          xref +
          '\n%%EOF\n'
      )
    )
    const output = new Uint8Array(offset)
    let cursor = 0
    for (const chunk of pieces) {
      output.set(chunk, cursor)
      cursor += chunk.length
    }
    return output
  }
  return { add, update, finish }
}

export function linkPDFPages(data: Uint8Array, slides: (PDFLinkPage | undefined)[]) {
  if (!slides.some((page) => page?.links.length)) return data
  const index = skiaIndex(data)
  if (!index) return data
  const pages = pageTree(index)
  if (pages.length !== slides.length) return data
  const destinations = new Map<string, number>()
  slides.forEach((slide, i) => {
    if (slide) destinations.set(slide.slide, pages[i].id)
  })
  const writer = revision(data, index)
  slides.forEach((slide, i) => {
    if (!slide?.links.length) return
    const references: string[] = []
    for (const link of slide.links) {
      const object = annotation(link, destinations)
      if (object) references.push(writer.add(object))
    }
    writer.update(pages[i], references)
  })
  return writer.finish()
}
