import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'

import { isVariableFont, isWOFF2, sfntFont } from '@open-pencil/core/text'
import { FIXTURES } from '@open-pencil/test-support/paths'

const font = (name: string) => Bun.file(join(FIXTURES, 'fonts', name)).arrayBuffer()

describe('sfntFont', () => {
  test('decompresses a WOFF2 font into the TrueType font it holds, axes included', async () => {
    const woff2 = await font('InterVariable-Faces.woff2')
    expect(isWOFF2(woff2)).toBe(true)
    const sfnt = await sfntFont(woff2)
    expect(isWOFF2(sfnt)).toBe(false)
    expect(new DataView(sfnt).getUint32(0)).toBe(0x00010000)
    expect(isVariableFont(sfnt)).toBe(true)
  })

  test('keeps an sfnt font as it is', async () => {
    const ttf = await font('InterVariable-Latin.ttf')
    expect(await sfntFont(ttf)).toBe(ttf)
  })

  test('a broken WOFF2 does not prevent subsequent or concurrent font selections', async () => {
    const data = await font('InterVariable-Faces.woff2')
    expect(await sfntFont(data.slice(0, 40)).catch(() => null)).toBeNull()
    const [first, second] = await Promise.all([sfntFont(data), sfntFont(data)])
    expect(first).not.toBe(second)
    expect(isVariableFont(first)).toBe(true)
    expect(isVariableFont(second)).toBe(true)
  })
})
