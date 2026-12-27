import { expect, test } from 'bun:test'

import { fontManager, type FontFamilyOption } from '@open-pencil/core/text'
import { repoPath } from '@open-pencil/test-support/paths'

import { byFamily } from '@/app/editor/fonts/catalog'
import { hasSystemCyrillic, systemFontCandidates } from '@/app/editor/fonts/cyrillic'
import type { UserFont } from '@/app/editor/fonts/personal'
import { defaultFontFilters, filterFontFamilies, personalFaces } from '@/app/editor/fonts/picker'

const names = ['Lora', 'Inter', 'Archivo', 'Manrope', 'JetBrains Mono', 'System Family']
const rows: FontFamilyOption[] = names.map((family) => ({ family, source: 'local' }))
const catalog = {
  pack: byFamily.value,
  personal: personalFaces([]),
  favorites: new Set(['Lora', 'Archivo', 'Manrope']),
  recent: new Map([
    ['Manrope', 0],
    ['Lora', 1],
    ['Inter', 2]
  ])
}
function listed(overrides: Partial<ReturnType<typeof defaultFontFilters>>) {
  return filterFontFamilies(rows, { ...defaultFontFilters(), ...overrides }, catalog).map(
    (row) => row.family
  )
}

test('reopening resets the source, style and Cyrillic filters without losing search order', () => {
  const filters = defaultFontFilters()
  filters.tab = 'custom'
  filters.cyrillic = true
  filters.filter = 'serif'
  expect(filterFontFamilies(rows, filters, catalog)).toHaveLength(0)
  expect(filterFontFamilies(rows, defaultFontFilters(), catalog)).toBe(rows)
  expect(listed({ tab: 'recent' })).toEqual(['Manrope', 'Lora', 'Inter'])
  expect(listed({ tab: 'favorites' })).toEqual(['Lora', 'Archivo', 'Manrope'])
  expect(rows.map((option) => option.family)).toEqual(names)
})

test('source, category, language and supported faces compose on the local catalog', () => {
  expect(listed({ tab: 'favorites', cyrillic: true, filter: 'sans' })).toEqual(['Manrope'])
  expect(listed({ filter: 'serif', cyrillic: true })).toEqual(['Lora'])
  expect(listed({ filter: 'italic', tab: 'favorites' })).toEqual(['Lora', 'Archivo'])
  expect(listed({ filter: 'mono', cyrillic: true })).toEqual(['JetBrains Mono'])
  expect(listed({ filter: 'installed' })).toEqual(['System Family'])
  expect(listed({ filter: 'packOnly' })).toEqual(names.slice(0, -1))
  expect(listed({ filter: 'bold', tab: 'favorites' })).toEqual(['Lora', 'Archivo', 'Manrope'])
  expect(listed({ filter: 'variable', tab: 'recent' })).toEqual(['Manrope', 'Lora', 'Inter'])
})

test('a personal family appears once across multiple styles and participates in the Cyrillic filter', async () => {
  const bytes = await Bun.file(repoPath('packages/core/assets/InterVariable.ttf')).arrayBuffer()
  const family = 'Local Inter Test'
  const face: UserFont['faces'][number] = {
    family,
    aliases: [],
    style: 'Regular',
    postscriptName: null,
    listed: null,
    instances: [],
    weight: 400,
    italic: false,
    normalWidth: true,
    weightAxis: null,
    drawable: true,
    handle: { key: 'test' }
  }
  const personal = personalFaces([
    {
      id: 'file',
      name: 'test.ttf',
      size: bytes.byteLength,
      faces: [face, { ...face, style: 'Bold', weight: 700 }]
    }
  ])
  expect(personal.size).toBe(1)
  await fontManager.markLoaded(family, 'Regular', bytes)
  const source: FontFamilyOption = { family, source: 'local' }
  const results = filterFontFamilies(
    [...rows, source],
    { tab: 'custom', filter: 'bold', cyrillic: true },
    { ...catalog, personal }
  )
  expect(results).toEqual([source])
})

test('opening a large list does not inspect individual files, glyphs or styles', () => {
  const many = Array.from({ length: 5000 }, (_, i): FontFamilyOption => ({
    family: 'Test ' + i,
    source: 'local'
  }))
  expect(filterFontFamilies(many, defaultFontFilters(), catalog)).toBe(many)
  expect(
    filterFontFamilies(many, { ...defaultFontFilters(), tab: 'favorites' }, catalog)
  ).toHaveLength(0)
})

test('only local families outside the pack and user files need a Cyrillic preview', () => {
  const candidates = systemFontCandidates(
    [...rows, { family: 'Online', source: 'google' }, { family: 'Import', source: 'local' }],
    catalog.pack,
    new Map([['Import', true]])
  )
  expect(candidates.map((item) => item.family)).toEqual(['System Family'])
  const result = filterFontFamilies(
    rows,
    { tab: 'all', filter: 'installed', cyrillic: true },
    {
      ...catalog,
      systemCyrillic: new Set(['System Family'])
    }
  )
  expect(result).toEqual(candidates)
})

test('a changing fallback width signals missing Cyrillic letters', () => {
  const canvas = {
    font: '',
    measureText(text: string) {
      expect(text).toContain('Ё')
      expect(text).toContain('я')
      const usesFallback = this.font.includes('Latin only') && this.font.endsWith('serif')
      return { width: usesFallback ? 1200 : 985 }
    }
  }
  expect(hasSystemCyrillic(canvas, 'System Family')).toBe(true)
  expect(hasSystemCyrillic(canvas, 'Latin only')).toBe(false)
})
