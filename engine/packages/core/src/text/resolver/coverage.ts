import { fontFallbackScriptForCharacter } from '#core/text/fallbacks'
import type { FontFallbackScript } from '#core/text/fallbacks'

export interface ObservedShapedLine {
  textRange: { last: number }
  runs: Array<{ glyphs: Uint16Array; offsets: Uint32Array }>
}

interface CodePointSpan {
  character: string
  utf8Start: number
  utf16Start: number
}

function codePointSpans(text: string): { spans: CodePointSpan[]; utf8Length: number } {
  const spans: CodePointSpan[] = []
  let utf8Start = 0
  let utf16Start = 0

  for (const character of text) {
    spans.push({ character, utf8Start, utf16Start })
    // A lone surrogate is encoded as U+FFFD, also three bytes.
    const first = character.charCodeAt(0)
    if (character.length === 2) utf8Start += 4
    else if (first < 0x80) utf8Start += 1
    else utf8Start += first < 0x800 ? 2 : 3
    utf16Start += character.length
  }

  return { spans, utf8Length: utf8Start }
}

export interface MissingGlyphOccurrence {
  character: string
  utf16Start: number
}

export function missingGlyphsByScript(
  occurrences: readonly MissingGlyphOccurrence[],
  languageAt?: (utf16Start: number) => string | null
): Map<FontFallbackScript, string[]> {
  const groups = new Map<FontFallbackScript, string[]>()
  for (const { character, utf16Start } of occurrences) {
    const script = fontFallbackScriptForCharacter(character, languageAt?.(utf16Start))
    if (!script) continue
    const characters = groups.get(script) ?? []
    characters.push(character)
    groups.set(script, characters)
  }
  return groups
}

export function missingGlyphOccurrences(
  text: string,
  lines: readonly ObservedShapedLine[],
  sourceOffsets?: readonly number[]
): MissingGlyphOccurrence[] {
  if (!text || lines.length === 0) return []
  // Most edits use loaded fonts. No missing glyph means no offset table to build.
  if (!lines.some((line) => line.runs.some((run) => run.glyphs.includes(0)))) return []
  const { spans, utf8Length } = codePointSpans(text)
  const finalLine = lines.at(-1)
  const finalOffset = finalLine ? finalLine.textRange.last : undefined
  const offsetsAreUtf16 = finalOffset === text.length && utf8Length !== text.length
  const spansByOffset = new Map<number, MissingGlyphOccurrence>()
  for (const [index, span] of spans.entries()) {
    const sourceIndex = sourceOffsets?.[index] ?? span.utf16Start
    spansByOffset.set(offsetsAreUtf16 ? span.utf16Start : span.utf8Start, {
      character: span.character,
      utf16Start: sourceIndex
    })
  }

  const missing = new Map<string, MissingGlyphOccurrence>()
  for (const line of lines) {
    for (const run of line.runs) {
      for (let index = 0; index < run.glyphs.length; index++) {
        if (run.glyphs[index] !== 0) continue
        const occurrence = spansByOffset.get(run.offsets[index])
        if (occurrence) missing.set(`${occurrence.utf16Start}\0${occurrence.character}`, occurrence)
      }
    }
  }
  return [...missing.values()]
}

export function missingGlyphCharacters(
  text: string,
  lines: readonly ObservedShapedLine[]
): string[] {
  return missingGlyphOccurrences(text, lines).map(({ character }) => character)
}

export function missingGlyphScripts(
  text: string,
  lines: readonly ObservedShapedLine[]
): FontFallbackScript[] {
  const scripts = new Set<FontFallbackScript>()
  for (const character of missingGlyphCharacters(text, lines)) {
    const script = fontFallbackScriptForCharacter(character)
    if (script) scripts.add(script)
  }
  return [...scripts]
}
