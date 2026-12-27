import { DOMParser, XMLSerializer, type Element } from '@xmldom/xmldom'
import { strFromU8, strToU8, unzipSync, type Unzipped } from 'fflate'

export type { Element }

export const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
export const REL_PART = 'http://schemas.openxmlformats.org/package/2006/relationships'
export const PPT = 'http://schemas.openxmlformats.org/presentationml/2006/main'
export const DRAWING = 'http://schemas.openxmlformats.org/drawingml/2006/main'
export const P14 = 'http://schemas.microsoft.com/office/powerpoint/2010/main'
export const EXTRA = 'urn:open-pencil:slides:1'
export const EXTENSION_ID = '{820207CA-8970-427B-819D-BFE66E65A883}'

const MAX_XML_BYTES = 64 * 1024 * 1024
const MAX_UNPACKED = 1024 * 1024 * 1024
const MAX_PARTS = 30000

/** Only XML relationships, presentation parts and embedded assets are read. Nothing in
 * a presentation is executed, opened as a local path, or fetched over the network. */
export function unpack(bytes: Uint8Array): Unzipped {
  let total = 0
  let files = 0
  return unzipSync(bytes, {
    filter(part) {
      if (++files > MAX_PARTS) throw new Error('Too many parts in this presentation')
      if (!/^(?:ppt\/|_rels\/\.rels$|\[Content_Types\]\.xml$)/.test(part.name)) return false
      if (part.name.endsWith('/') || part.name.split('/').includes('..')) return false
      if (!/\.(?:xml|rels)$/i.test(part.name) && !part.name.startsWith('ppt/media/')) return false
      total += part.originalSize
      if (
        total > MAX_UNPACKED ||
        (part.originalSize > MAX_XML_BYTES && /\.(?:xml|rels)$/i.test(part.name))
      )
        throw new Error('Presentation exceeds the supported unpacked size')
      return true
    }
  })
}

/** XML in a PresentationML package has no DTD. Documents with entity declarations are refused. */
export function xml(data: Uint8Array): Element {
  const markup = strFromU8(data).replace(/^\uFEFF/, '')
  if (/<!DOCTYPE|<!ENTITY/i.test(markup))
    throw new Error('Unexpected XML declaration in presentation')
  const root = new DOMParser({
    onError(level, message) {
      if (level !== 'warning') throw new Error(message)
    }
  }).parseFromString(markup, 'application/xml').documentElement
  if (!root) throw new Error('Empty XML part in presentation')
  return root
}

export function bytes(root: Element) {
  return strToU8(new XMLSerializer().serializeToString(root))
}

export type Parent = Element | null | undefined

export function children(element: Parent, name?: string): Element[] {
  return element
    ? Array.from(element.children).filter((child) => !name || child.localName === name)
    : []
}
export function child(element: Parent, name: string) {
  if (element) for (const item of element.children) if (item.localName === name) return item
}
export function path(element: Parent, ...names: string[]) {
  let node = element ?? undefined
  for (const name of names) node = child(node, name)
  return node
}
export function all(element: Parent, name: string): Element[] {
  return element ? Array.from(element.getElementsByTagNameNS('*', name)) : []
}
export function find(element: Parent, name: string) {
  return element?.getElementsByTagNameNS('*', name).item(0) ?? undefined
}
export function attr(element: Parent, name: string, fallback = '') {
  return element?.getAttribute(name) ?? fallback
}
export function num(element: Parent, name: string, fallback = 0) {
  const raw = attr(element, name)
  if (raw === '') return fallback
  const value = Number(raw)
  return Number.isFinite(value) ? value : fallback
}
export function yes(element: Parent, name: string, fallback = false) {
  const value = attr(element, name)
  return value ? value === '1' || value === 'true' || value === 'on' : fallback
}
export function reference(element: Parent, name = 'id') {
  return element?.getAttributeNS(REL, name) ?? attr(element, 'r:' + name)
}

const NS: Record<string, string> = {
  p: PPT,
  a: DRAWING,
  p14: P14,
  sx: EXTRA,
  mc: 'http://schemas.openxmlformats.org/markup-compatibility/2006',
  p159: 'http://schemas.microsoft.com/office/powerpoint/2015/09/main'
}
export function add(parent: Element, name: string, attrs: Record<string, string | number> = {}) {
  const ns = name.includes(':') ? NS[name.split(':')[0]] : parent.namespaceURI
  if (!parent.ownerDocument) throw new Error('Invalid XML part')
  const node = parent.ownerDocument.createElementNS(ns, name)
  for (const [key, value] of Object.entries(attrs)) {
    if (key.startsWith('r:')) node.setAttributeNS(REL, key, String(value))
    else node.setAttribute(key, String(value))
  }
  parent.appendChild(node)
  return node
}

export function relPath(file: string) {
  const at = file.lastIndexOf('/') + 1
  return file.slice(0, at) + '_rels/' + file.slice(at) + '.rels'
}

function localTarget(file: string, target: string) {
  if (!target || target.startsWith('//') || target.includes('\\') || target.includes(':')) return
  const parts = target.startsWith('/') ? [] : file.split('/').slice(0, -1)
  for (const piece of target.split('/')) {
    if (!piece || piece === '.') continue
    if (piece === '..') {
      if (!parts.length) return
      parts.pop()
    } else parts.push(piece)
  }
  return parts.join('/')
}

export interface Relationship {
  type: string
  file?: string
  link?: string
}

export interface Part {
  file: string
  root: Element
  rels: Map<string, Relationship>
}

export function related(part: Part | undefined, type: string) {
  if (part)
    for (const entry of part.rels.values()) if (entry.type === type && entry.file) return entry.file
}

function relationships(file: string, data: Uint8Array | undefined) {
  const rels = new Map<string, Relationship>()
  if (data)
    for (const rel of children(xml(data), 'Relationship')) {
      const target = attr(rel, 'Target')
      const type = attr(rel, 'Type').split('/').at(-1) ?? ''
      if (attr(rel, 'TargetMode') === 'External') {
        if (type === 'hyperlink' && /^(?:https?:\/\/|mailto:)/i.test(target))
          rels.set(attr(rel, 'Id'), { type, link: target })
        continue
      }
      const local = localTarget(file, target)
      if (local) rels.set(attr(rel, 'Id'), { type, file: local })
    }
  return rels
}

/** A part can only look up other parts in this already-open archive. Shared masters
 * and layouts are parsed just once. Slide bodies are released after conversion. */
export class PresentationPackage {
  private entries: Unzipped
  private cache = new Map<string, Part>()
  constructor(data: Uint8Array) {
    this.entries = unpack(data)
  }
  asset(file: string | undefined): Uint8Array | undefined {
    if (!file || !Object.hasOwn(this.entries, file)) return
    return this.entries[file]
  }
  read(file: string | undefined): Part | undefined {
    if (!file || !file.endsWith('.xml')) return
    const cached = this.cache.get(file)
    if (cached) return cached
    const data = this.asset(file)
    if (!data) return
    const part = { file, root: xml(data), rels: relationships(file, this.asset(relPath(file))) }
    if (!file.startsWith('ppt/slides/') && !file.startsWith('ppt/notesSlides/'))
      this.cache.set(file, part)
    return part
  }
  related(part: Part | undefined, type: string) {
    return this.read(related(part, type))
  }
  main() {
    const rels = relationships('', this.asset('_rels/.rels'))
    const main = Array.from(rels.values()).find((ref) => ref.type === 'officeDocument')
    const presentation = this.read(main?.file ?? 'ppt/presentation.xml')
    if (presentation?.root.localName !== 'presentation')
      throw new Error('This file is not a PowerPoint presentation')
    return presentation
  }
}
