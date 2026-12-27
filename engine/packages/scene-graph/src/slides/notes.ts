import type { SpeakerNotesFormat } from './notes/schema'
export { type SpeakerNotesFormat, speakerNotesFormatSchema } from './notes/schema'

/** Text-node formatting flags in a Lexical speaker-notes record. */
export const NOTE_MARK = {
  bold: 1,
  italic: 2,
  strike: 4,
  underline: 8,
  code: 16,
  subscript: 32,
  superscript: 64,
  highlight: 128
} as const

export interface NoteRun {
  text: string
  format: number
}
export interface NoteParagraph {
  kind: 'paragraph' | 'number' | 'bullet'
  depth: number
  runs: NoteRun[]
}
export interface SpeakerNotes {
  notes: string
  notesFormat?: SpeakerNotesFormat
}

/** The plain text remains the source used by search, plugins and plain editors.
 * Formatting stores offsets only, never a second copy of a speaker's words. */
export function notesFromParagraphs(lines: readonly NoteParagraph[]): SpeakerNotes {
  const marks: SpeakerNotesFormat['marks'] = []
  const lists: SpeakerNotesFormat['lists'] = []
  const words: string[] = []
  let pos = 0
  let row = 0
  for (const [index, line] of lines.entries()) {
    if (index) {
      words.push('\n')
      pos++
      row++
    }
    if (line.kind !== 'paragraph')
      lists.push({ row, kind: line.kind, depth: Math.max(0, Math.min(8, line.depth)) })
    for (const run of line.runs) {
      const format = run.format & 255
      const value = run.text.replaceAll('\r\n', '\n').replaceAll('\r', '\n')
      if (!value) continue
      const chunks = value.split('\n')
      for (const [part, text] of chunks.entries()) {
        if (part) {
          pos++
          row++
        }
        if (!text) continue
        const last = marks.at(-1)
        if (format) {
          if (last && last.start + last.length === pos && last.format === format)
            last.length += text.length
          else marks.push({ start: pos, length: text.length, format })
        }
        pos += text.length
      }
      words.push(value)
    }
  }
  const notes = words.join('')
  return marks.length || lists.length ? { notes, notesFormat: { marks, lists } } : { notes }
}

/** Turn a slide's text into safe, display-independent runs in one pass. */
export function noteParagraphs(text: string, format?: SpeakerNotesFormat): NoteParagraph[] {
  const lists = new Map(format?.lists.map((row) => [row.row, row]))
  const spans = format?.marks ?? []
  let start = 0
  let index = 0
  return text.split('\n').map((line, row) => {
    const end = start + line.length
    const list = lists.get(row)
    const runs: NoteRun[] = []
    let cursor = start
    while (index < spans.length && cursor < end) {
      const span = spans[index]
      if (span.start >= end) break
      const limit = Math.min(end, span.start + span.length)
      if (span.start > cursor) runs.push({ text: text.slice(cursor, span.start), format: 0 })
      const from = Math.max(cursor, span.start)
      if (limit > from) runs.push({ text: text.slice(from, limit), format: span.format })
      cursor = Math.max(cursor, limit)
      if (span.start + span.length <= end) index++
    }
    if (cursor < end) runs.push({ text: text.slice(cursor, end), format: 0 })
    start = end + 1
    return { runs, kind: list?.kind ?? 'paragraph', depth: list?.depth ?? 0 }
  })
}

/** Lists are structurally identical for the native editor, Figma and the private presenter. */
export interface NoteList {
  kind: 'bullet' | 'number'
  items: { runs: NoteRun[]; lists: NoteList[] }[]
}
export type NoteBlock = NoteList | { kind: 'paragraph'; runs: NoteRun[] }

export function noteBlocks(text: string, format?: SpeakerNotesFormat): NoteBlock[] {
  const blocks: NoteBlock[] = []
  const stack: NoteList[] = []
  for (const line of noteParagraphs(text, format)) {
    if (line.kind === 'paragraph') {
      blocks.push({ kind: 'paragraph', runs: line.runs })
      stack.length = 0
      continue
    }
    const depth = Math.max(0, Math.min(stack.length, line.depth))
    stack.length = Math.min(stack.length, depth + 1)
    if (stack[depth]?.kind !== line.kind) {
      const list: NoteList = { kind: line.kind, items: [] }
      const parent = stack[depth - 1]?.items.at(-1)
      if (parent) parent.lists.push(list)
      else blocks.push(list)
      stack[depth] = list
    }
    stack[depth].items.push({ runs: line.runs, lists: [] })
  }
  return blocks
}
