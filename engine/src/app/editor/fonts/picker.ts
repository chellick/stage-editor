import { fontGlyphCoverageSync, fontManager, type FontFamilyOption } from '@open-pencil/core/text'

import type { OfflineFamily } from './catalog'
import type { UserFont } from './personal'

export const fontTabs = ['all', 'favorites', 'recent', 'custom'] as const
export const fontCategories = ['sans', 'serif', 'display', 'hand', 'mono'] as const
export const fontFaceFilters = ['bold', 'italic', 'variable'] as const
export const fontSources = ['packOnly', 'installed'] as const
export type FontTab = (typeof fontTabs)[number]
export type FontFilter =
  | 'allStyles'
  | (typeof fontCategories)[number]
  | (typeof fontFaceFilters)[number]
  | (typeof fontSources)[number]

interface FontFilters {
  tab: FontTab
  filter: FontFilter
  cyrillic: boolean
}

type PersonalFace = UserFont['faces'][number]
interface FontCatalog {
  systemCyrillic?: ReadonlySet<string>
  pack: ReadonlyMap<string, OfflineFamily>
  personal: ReadonlyMap<string, PersonalFace[]>
  favorites: ReadonlySet<string>
  recent: ReadonlyMap<string, number>
}

export function personalFaces(files: UserFont[]) {
  const result = new Map<string, PersonalFace[]>()
  for (const file of files) {
    for (const face of file.faces) {
      const current = result.get(face.family)
      if (current) current.push(face)
      else result.set(face.family, [face])
    }
  }
  return result
}

export function defaultFontFilters(): FontFilters {
  return { tab: 'all', filter: 'allStyles', cyrillic: false }
}

interface FontFaceInfo {
  weight: number
  italic: boolean
  weightAxis?: number[] | null
}

function supportsFace(face: FontFaceInfo, filter: FontFilter) {
  if (filter === 'variable') return !!face.weightAxis
  if (filter === 'italic') return face.italic
  return (
    face.weight === 700 ||
    (!!face.weightAxis && face.weightAxis[0] <= 700 && face.weightAxis[1] >= 700)
  )
}

function matchesFilter(option: FontFamilyOption, catalog: FontCatalog, filter: FontFilter) {
  if (filter === 'allStyles') return true
  const { family, source } = option
  const pack = catalog.pack.get(family)
  const personal = catalog.personal.get(family)
  const offline = !!pack || family === 'Inter' || source === 'bundled'
  if (filter === 'packOnly') return offline
  if (filter === 'installed') return source === 'local' && !offline && !personal
  if (filter === 'bold' || filter === 'italic' || filter === 'variable') {
    if (family === 'Inter') return true
    const faces = personal ?? pack?.files ?? fontManager.familyFacesSync(family)
    return faces?.some((face) => supportsFace(face, filter))
  }
  return (family === 'Inter' ? 'sans' : pack?.category) === filter
}

function supportsCyrillic(family: string, catalog: FontCatalog) {
  if (family === 'Inter') return true
  const packaged = catalog.pack.get(family)
  // Catalog checks must never read every font file to display a filter.
  if (packaged && !catalog.personal.has(family)) return packaged.cyrillic
  const personal = catalog.personal.get(family)
  const styles = personal?.map((face) => face.style) ?? ['Regular']
  for (const style of styles) {
    const coverage = fontGlyphCoverageSync(family, style, 'Ж')
    if (coverage === 'has') return true
    if (coverage === 'missing') return false
  }
  if (personal?.some((face) => face.handle.cyrillic)) return true
  return packaged?.cyrillic ?? catalog.systemCyrillic?.has(family) ?? false
}

/** The only sort is the small recent list. Preserve search ranking everywhere else. */
export function filterFontFamilies(
  items: FontFamilyOption[],
  filters: FontFilters,
  catalog: FontCatalog
) {
  const { tab, filter, cyrillic } = filters
  if (tab === 'all' && filter === 'allStyles' && !cyrillic) return items
  const rows = items.filter((option) => {
    const { family } = option
    if (tab === 'favorites' && !catalog.favorites.has(family)) return false
    if (tab === 'recent' && !catalog.recent.has(family)) return false
    if (tab === 'custom' && !catalog.personal.has(family)) return false
    if (cyrillic && !supportsCyrillic(family, catalog)) return false
    return matchesFilter(option, catalog, filter)
  })
  if (tab === 'recent') {
    rows.sort(
      (a, b) =>
        (catalog.recent.get(a.family) ?? Infinity) - (catalog.recent.get(b.family) ?? Infinity)
    )
  }
  return rows
}
