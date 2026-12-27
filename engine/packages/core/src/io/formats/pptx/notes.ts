import type { Unzipped } from 'fflate'

import {
  NOTE_MARK,
  notesFromParagraphs,
  noteParagraphs,
  type SlideSettings,
  type NoteParagraph,
  type NoteRun
} from '@open-pencil/scene-graph/slides'

import {
  add,
  attr,
  bytes,
  child,
  children,
  find,
  num,
  path,
  xml,
  yes,
  type Element,
  type Part
} from './opc'

function body(shape: Element) {
  const type = attr(find(shape, 'ph'), 'type')
  if (type === 'body' || type === '') return child(shape, 'txBody')
}

function marks(run: Element): number {
  const style = child(run, 'rPr')
  let format = 0
  if (yes(style, 'b')) format |= NOTE_MARK.bold
  if (yes(style, 'i')) format |= NOTE_MARK.italic
  if (attr(style, 'u', 'none') !== 'none') format |= NOTE_MARK.underline
  if (attr(style, 'strike', 'noStrike') !== 'noStrike') format |= NOTE_MARK.strike
  if (child(style, 'highlight')) format |= NOTE_MARK.highlight
  if (num(style, 'baseline') > 0) format |= NOTE_MARK.superscript
  if (num(style, 'baseline') < 0) format |= NOTE_MARK.subscript
  if (attr(child(style, 'latin'), 'typeface') === 'Consolas') format |= NOTE_MARK.code
  return format
}

function paragraph(node: Element): NoteParagraph {
  const style = child(node, 'pPr')
  let kind: NoteParagraph['kind'] = 'paragraph'
  if (child(style, 'buAutoNum')) kind = 'number'
  else if (child(style, 'buChar')) kind = 'bullet'
  const depth = Math.trunc(Math.min(8, Math.max(0, num(style, 'lvl'))))
  const runs: NoteRun[] = []
  for (const item of children(node)) {
    const text = item.localName === 'br' ? '\n' : child(item, 't')?.textContent
    if (text) runs.push({ text, format: marks(item) })
  }
  return { kind, depth, runs }
}

export function readSpeakerNotes(part: Part | undefined) {
  const paragraphs: NoteParagraph[] = []
  for (const shape of children(path(part?.root, 'cSld', 'spTree'), 'sp')) {
    const source = children(body(shape), 'p').map(paragraph)
    if (source.some((line) => line.runs.length)) for (const item of source) paragraphs.push(item)
  }
  return notesFromParagraphs(paragraphs)
}

function writeRun(parent: Element, run: NoteRun) {
  const text = add(parent, 'a:r')
  const style = add(text, 'a:rPr')
  const { format } = run
  if (format & NOTE_MARK.bold) style.setAttribute('b', '1')
  if (format & NOTE_MARK.italic) style.setAttribute('i', '1')
  if (format & NOTE_MARK.underline) style.setAttribute('u', 'sng')
  if (format & NOTE_MARK.strike) style.setAttribute('strike', 'sngStrike')
  if (format & NOTE_MARK.superscript) style.setAttribute('baseline', '30000')
  if (format & NOTE_MARK.subscript) style.setAttribute('baseline', '-25000')
  if (format & NOTE_MARK.highlight) add(add(style, 'a:highlight'), 'a:srgbClr', { val: 'FFE589' })
  if (format & NOTE_MARK.code) add(style, 'a:latin', { typeface: 'Consolas' })
  add(text, 'a:t').textContent = run.text
}

/** Replace the editable notes body only, leaving the page thumbnail, number
 * field and all the master/layout relationships PptxGenJS wrote it with. */
export function writeSpeakerNotes(
  data: Uint8Array<ArrayBuffer> | undefined,
  slide: SlideSettings | null
) {
  if (!data || !slide?.notesFormat || !slide.notes) return data
  const root = xml(data)
  const dest = children(path(root, 'cSld', 'spTree'), 'sp')
    .map(body)
    .find(Boolean)
  if (!dest) return data
  for (const item of children(dest, 'p')) dest.removeChild(item)
  for (const line of noteParagraphs(slide.notes, slide.notesFormat)) {
    const p = add(dest, 'a:p')
    const attrs = add(p, 'a:pPr', { lvl: line.depth })
    if (line.kind === 'number') add(attrs, 'a:buAutoNum', { type: 'arabicPeriod' })
    else if (line.kind === 'bullet') add(attrs, 'a:buChar', { char: '•' })
    else add(attrs, 'a:buNone')
    for (const run of line.runs) writeRun(p, run)
    add(p, 'a:endParaRPr')
  }
  return bytes(root)
}

/** PptxGenJS emits per-slide notes parts even without addNotes(). A notes-free
 * package carries neither the placeholder bodies nor relationships to masters. */
function removeNotesRelationships(rels: Element) {
  for (const rel of children(rels, 'Relationship')) {
    if (/\/notes(?:Slide|Master)$/.test(attr(rel, 'Type'))) rels.removeChild(rel)
  }
}

function removeNotesParts(files: Unzipped, contentTypes: Element) {
  for (const name of Object.keys(files)) {
    if (/^ppt\/notes(?:Slides|Masters)\//.test(name)) Reflect.deleteProperty(files, name)
  }
  for (const item of children(contentTypes, 'Override')) {
    if (/^\/ppt\/notes(?:Slides|Masters)\//.test(attr(item, 'PartName')))
      contentTypes.removeChild(item)
  }
  const presentation = xml(files['ppt/presentation.xml'])
  const masters = child(presentation, 'notesMasterIdLst')
  if (masters) presentation.removeChild(masters)
  files['ppt/presentation.xml'] = bytes(presentation)
  const rels = xml(files['ppt/_rels/presentation.xml.rels'])
  removeNotesRelationships(rels)
  files['ppt/_rels/presentation.xml.rels'] = bytes(rels)
  if (files['docProps/app.xml']) {
    const metadata = xml(files['docProps/app.xml'])
    const count = child(metadata, 'Notes')
    if (count) count.textContent = '0'
    files['docProps/app.xml'] = bytes(metadata)
  }
}

export function noteWriter(files: Unzipped, contentTypes: Element, includeNotes: boolean) {
  if (!includeNotes) {
    removeNotesParts(files, contentTypes)
    return removeNotesRelationships
  }
  return (_rels: Element, index: number, slide: SlideSettings | null) => {
    const name = 'ppt/notesSlides/notesSlide' + String(index + 1) + '.xml'
    const notes = writeSpeakerNotes(files[name], slide)
    if (notes) files[name] = notes
  }
}
