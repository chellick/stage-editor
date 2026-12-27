import { afterAll, beforeAll, expect, test } from 'bun:test'

import { Window } from 'happy-dom'

import { NOTE_MARK, noteBlocks, notesFromParagraphs } from '@open-pencil/scene-graph/slides'

import {
  readSpeakerEditor,
  keyboardFormat,
  isNoteHighlight
} from '@/app/editor/slides/notes/editor'
import renderSpeakerNotes from '@/app/editor/slides/notes/render.js'

const saved = Object.getOwnPropertyDescriptor(globalThis, 'HTMLElement')
let dom: Window
beforeAll(() => {
  dom = new Window()
  Object.defineProperty(globalThis, 'HTMLElement', { value: dom.HTMLElement, configurable: true })
})
afterAll(async () => {
  if (saved) Object.defineProperty(globalThis, 'HTMLElement', saved)
  else Reflect.deleteProperty(globalThis, 'HTMLElement')
  await dom.happyDOM.close()
})
test('the private presenter and rich field display markup-like strings as text and round trip their real runs', () => {
  const field = dom.document.createElement('div')
  const data = notesFromParagraphs([
    {
      kind: 'paragraph',
      depth: 0,
      runs: [
        { text: 'Look up ', format: NOTE_MARK.bold },
        { text: '<img src=x>', format: NOTE_MARK.italic | NOTE_MARK.highlight }
      ]
    },
    { kind: 'number', depth: 0, runs: [{ text: 'Report', format: 0 }] },
    {
      kind: 'bullet',
      depth: 1,
      runs: [{ text: '2 + 2', format: NOTE_MARK.underline | NOTE_MARK.strike }]
    },
    { kind: 'paragraph', depth: 0, runs: [] },
    { kind: 'paragraph', depth: 0, runs: [{ text: '🔴', format: NOTE_MARK.code }] }
  ])
  renderSpeakerNotes(field as never, noteBlocks(data.notes, data.notesFormat))
  expect(field.querySelector('img')).toBeNull()
  expect(field.querySelector('em mark')?.textContent).toBe('<img src=x>')
  expect(field.querySelector('ol li ul li s u')?.textContent).toBe('2 + 2')
  expect(readSpeakerEditor(field as never)).toEqual(data)
})
test('read editable block and list structure without preserving URLs, attributes or arbitrary styles', () => {
  const doc = dom.document
  const field = doc.createElement('div')
  const row = doc.createElement('div')
  const text = doc.createElement('span')
  text.textContent = 'Résumé'
  text.style.fontWeight = '700'
  text.style.backgroundColor = '#ffe589'
  row.appendChild(text)
  field.appendChild(row)
  const list = doc.createElement('ul')
  const item = doc.createElement('li')
  const label = doc.createElement('i')
  label.textContent = 'Next'
  item.appendChild(label)
  list.appendChild(item)
  field.appendChild(list)
  expect(readSpeakerEditor(field as never)).toEqual({
    notes: 'Résumé\nNext',
    notesFormat: {
      marks: [
        { start: 0, length: 6, format: 129 },
        { start: 7, length: 4, format: 2 }
      ],
      lists: [{ kind: 'bullet', depth: 0, row: 1 }]
    }
  })
})
test('formatting shortcuts use physical keys with either keyboard layout and respect input-method composition', () => {
  const command = (options: Partial<KeyboardEvent>) => keyboardFormat(options as KeyboardEvent)
  expect(command({ metaKey: true, code: 'KeyB', key: 'и' })).toBe('bold')
  expect(command({ ctrlKey: true, code: 'KeyU' })).toBe('underline')
  expect(command({ ctrlKey: true, shiftKey: true, code: 'Digit8' })).toBe('insertUnorderedList')
  expect(command({ metaKey: true, code: 'KeyB', isComposing: true })).toBeUndefined()
  expect(command({ code: 'KeyI' })).toBeUndefined()
})
test('the transparent editor does not mistake its parent background for a text highlight', () => {
  expect(isNoteHighlight('oklab(0.562401 0 0 / 0.05)')).toBe(false)
  expect(isNoteHighlight('rgb(255, 255, 255)')).toBe(false)
  expect(isNoteHighlight('rgb(255, 229, 137)')).toBe(true)
})
