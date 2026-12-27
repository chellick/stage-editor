import { clamp } from 'es-toolkit/math'
import { OPS, Util } from 'pdfjs-dist'
import type { PageViewport, PDFPageProxy } from 'pdfjs-dist'

import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { standardStyleName } from '@open-pencil/scene-graph/font-style'

import { listFamilies, loadFont } from '@/app/editor/fonts'

type Ink = { hex: string; alpha: number; mode: number }
type GlyphRun = Ink & { start: number; end: number; index: number }
export type PageLine = {
  str: string
  px: number
  py: number
  w: number
  size: number
  baseline: number
  family: string
  weight: number
  italic: boolean
  ink: Ink
  ops: number[]
  tracking: number
}
function compact(s: string) {
  return s.normalize('NFKC').replace(/\s|\u00ad/g, '')
}
function glyphText(obj: unknown) {
  if (!Array.isArray(obj)) return ''
  let text = ''
  for (const g of obj) {
    if (g && typeof g === 'object' && typeof g.unicode === 'string') text += g.unicode
  }
  return compact(text)
}

// Only replace complete text showing operators. Text clipping, pattern paints and
// partial matches remain in the artwork. A word can consist of many single-glyph draws.
async function operators(page: PDFPageProxy) {
  const { fnArray, argsArray } = await page.getOperatorList()
  const stack: Ink[] = []
  const runs: GlyphRun[] = []
  let ink: Ink = { hex: '#000000', alpha: 1, mode: 0 }
  let source = ''
  for (let i = 0; i < fnArray.length; i++) {
    const op = fnArray[i]
    const args: unknown = argsArray[i]
    const first: unknown = Array.isArray(args) ? args[0] : undefined
    if (op === OPS.save || op === OPS.paintFormXObjectBegin) stack.push({ ...ink })
    else if (op === OPS.restore || op === OPS.paintFormXObjectEnd) ink = stack.pop() ?? ink
    else if (op === OPS.setFillRGBColor || op === OPS.setFillGray) {
      ink.hex = typeof first === 'string' && /^#[a-f\d]{6}$/i.test(first) ? first : ''
    } else if (op === OPS.setFillColorN || op === OPS.setFillColor) ink.hex = ''
    else if (op === OPS.setTextRenderingMode && typeof first === 'number') ink.mode = first
    else if (op === OPS.setGState && Array.isArray(first)) {
      for (const row of first)
        if (Array.isArray(row) && row[0] === 'ca' && typeof row[1] === 'number') ink.alpha = row[1]
    } else if (op === OPS.showText || op === OPS.showSpacedText) {
      const str = glyphText(first)
      if (!str) continue
      const start = source.length
      source += str
      runs.push({ ...ink, index: i, start, end: source.length })
      if (runs.length > 50000 || source.length > 100000) return
    }
  }
  return { source, runs }
}
function key(text: string) {
  return text.replace(/[^\p{L}\d]/gu, '').toLowerCase()
}

async function families() {
  const names = new Map<string, string>()
  for (const entry of await listFamilies())
    if (['bundled', 'local', 'fallback'].includes(entry.source))
      names.set(key(entry.family), entry.family)
  return names
}
const weightNames: [RegExp, number][] = [
  [/extra.?bold|ultra.?bold/i, 800],
  [/semi.?bold|demi/i, 600],
  [/bold/i, 700],
  [/black|heavy/i, 900],
  [/medium/i, 500],
  [/extra.?light|ultra.?light/i, 200],
  [/light/i, 300],
  [/thin/i, 100]
]

function typeface(page: PDFPageProxy, id: string, css: string, names: Map<string, string>) {
  const font: unknown = page.commonObjs.has(id) ? page.commonObjs.get(id) : undefined
  const name =
    font && typeof font === 'object' && 'name' in font && typeof font.name === 'string'
      ? font.name.replace(/^[A-Z]{6}\+/, '').slice(0, 200)
      : ''
  const plain = name.replace(
    /(?:[-_ ,.]*(?:extra|semi|demi|ultra)?(?:bold|black|thin|heavy|medium|regular|light|book|roman|italic|oblique|normal|[1-9]\d\d(?:wght)?|mt|ps|std))+$/i,
    ''
  )
  const fallback = /mono/.test(css) ? 'Roboto Mono' : css === 'serif' ? 'Noto Serif' : 'Inter'
  const family =
    names.get(key(name)) ?? names.get(key(plain)) ?? names.get(key(plain.split('-')[0])) ?? fallback
  const weight =
    Number(name.match(/(?:^|[-_])([1-9]\d\d)(?:wght)?/i)?.[1]) ||
    weightNames.find(([rule]) => rule.test(name))?.[1] ||
    400
  return { family, weight, italic: /italic|oblique/i.test(name) }
}
export async function pageLines(page: PDFPageProxy, viewport: PageViewport) {
  const [list, text, names] = await Promise.all([
    operators(page),
    page.getTextContent(),
    families()
  ])
  if (!list || !list.source || text.items.length > 3000) return []
  const faces = new Map<string, ReturnType<typeof typeface>>()
  const lines: PageLine[] = []
  let offset = 0,
    op = 0
  for (const item of text.items) {
    if (!('str' in item)) continue
    const normalized = compact(item.str)
    if (!normalized) continue
    if (!list.source.startsWith(normalized, offset)) {
      // Do not guess the correspondence when bidi reordering or a missing map
      // changes the extracted character stream.
      return []
    }
    const lo = offset,
      first = op
    offset += normalized.length
    while (op < list.runs.length && list.runs[op].end <= offset) op++
    const ink = list.runs[first]
    if (!ink || op === first || ink.start !== lo || list.runs[op - 1].end !== offset) continue
    if (item.dir !== 'ltr' || ink.mode !== 0 || !ink.hex || !(ink.alpha > 0.03 && ink.alpha <= 1))
      continue
    const ops = list.runs.slice(first, op)
    if (ops.some((x) => x.hex !== ink.hex || x.alpha !== ink.alpha || x.mode !== 0)) continue
    const style = text.styles[item.fontName]
    if (!style || style.vertical) continue
    const m = Util.transform(viewport.transform, item.transform)
    const size = Math.hypot(m[2], m[3])
    const width = item.width * Math.hypot(viewport.transform[0], viewport.transform[1])
    if (
      !Number.isFinite(width + size + m[4] + m[5]) ||
      m[0] <= 0 ||
      m[3] >= 0 ||
      Math.abs(m[1]) + Math.abs(m[2]) > 0.015 * size ||
      size < 3 ||
      size > viewport.height ||
      width <= 0
    )
      continue
    if (
      m[4] < -2 ||
      m[4] + width > viewport.width + 3 ||
      m[5] < size * 0.45 ||
      m[5] > viewport.height + 1
    )
      continue
    let face = faces.get(item.fontName)
    if (!face) {
      face = typeface(page, item.fontName, style.fontFamily, names)
      faces.set(item.fontName, face)
    }
    const sum = style.ascent + style.descent
    const baseline = clamp(Number.isFinite(sum) ? (1.12 + sum) / 2 : 0.9, 0.72, 1.04)
    lines.push({
      ...face,
      str: item.str,
      px: m[4],
      py: m[5],
      baseline,
      w: width,
      size,
      ink,
      tracking: 0,
      ops: ops.map((o) => o.index)
    })
  }
  if (faces.size > 32 || lines.length > 800) return []
  return lines
}

// Render a second, transparent sample containing only text. It acts as a
// reference for where the PDF renderer expected glyphs, including strokes
// that may later be obscured by a shape, picture, or clipping path.
export async function textInkFilter(page: PDFPageProxy) {
  const { fnArray } = await page.getOperatorList()
  const ignore = new Set([
    OPS.moveTo,
    OPS.lineTo,
    OPS.curveTo,
    OPS.curveTo2,
    OPS.curveTo3,
    OPS.closePath,
    OPS.rectangle,
    OPS.constructPath,
    OPS.stroke,
    OPS.closeStroke,
    OPS.fill,
    OPS.eoFill,
    OPS.fillStroke,
    OPS.eoFillStroke,
    OPS.closeFillStroke,
    OPS.closeEOFillStroke,
    OPS.endPath,
    OPS.clip,
    OPS.eoClip,
    OPS.shadingFill,
    OPS.paintImageMaskXObject,
    OPS.paintImageMaskXObjectGroup,
    OPS.paintImageXObject,
    OPS.paintInlineImageXObject,
    OPS.paintInlineImageXObjectGroup,
    OPS.paintImageXObjectRepeat,
    OPS.paintImageMaskXObjectRepeat,
    OPS.paintSolidColorImageMask
  ])
  return (i: number) => !ignore.has(fnArray[i])
}

// Verify that the removed operator actually produced visible ink at this line.
// Invisible OCR, covered text and masks are left in the original page image.
export function visibleLines(
  lines: PageLine[],
  original: HTMLCanvasElement,
  base: HTMLCanvasElement,
  ink: HTMLCanvasElement
) {
  const w = original.width,
    h = original.height
  const read = (canvas: HTMLCanvasElement) => canvas.getContext('2d')?.getImageData(0, 0, w, h).data
  const a = read(original),
    b = read(base),
    reference = read(ink)
  if (!a || !b || !reference) return []
  let budget = w * h * 6
  return lines.filter((line) => {
    const x0 = Math.max(0, Math.floor(line.px)),
      x1 = Math.min(w, Math.ceil(line.px + line.w))
    const y0 = Math.max(0, Math.floor(line.py - line.size * 0.87)),
      y1 = Math.min(h, Math.ceil(line.py + line.size * 0.2))
    budget -= (x1 - x0) * (y1 - y0)
    if (budget < 0) return false
    let min = x1,
      max = x0,
      count = 0,
      expected = 0
    const alphaThreshold = Math.round(50 * line.ink.alpha)
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * w + x) * 4
        const difference =
          Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])
        const alpha = reference[i + 3]
        if (alpha > alphaThreshold) {
          expected++
          if (difference <= 6) return false
          // Text drawn over this background should result in the pixels we
          // observed. A later opaque or translucent overlay invalidates that.
          for (let c = 0; c < 3; c++) {
            const composite = b[i + c] + ((reference[i + c] - b[i + c]) * alpha) / 255
            if (Math.abs(composite - a[i + c]) > 10) return false
          }
        }
        if (difference <= 12) continue
        min = Math.min(min, x)
        max = Math.max(max, x)
        count++
      }
    const margin = Math.max(2, line.size * 0.55)
    return expected > 0 && count > 0 && min < x0 + margin && max > x1 - margin
  })
}

export async function preparePageText(lines: PageLine[], signal?: AbortSignal) {
  const faces = new Map<string, Promise<ArrayBuffer | null>>()
  for (const l of lines) {
    const style = standardStyleName(l.weight, l.italic)
    const face = l.family + '|' + style
    if (!faces.has(face))
      faces.set(
        face,
        loadFont(l.family, style, '', signal).catch(() => null)
      )
  }
  await Promise.all(faces.values())
  signal?.throwIfAborted()
  const ctx = document.createElement('canvas').getContext('2d')
  if (!ctx) return
  for (const l of lines) {
    ctx.font =
      (l.italic ? 'italic ' : '') +
      l.weight +
      ' 100px ' +
      JSON.stringify(l.family) +
      ',Inter,sans-serif'
    const ratio = ctx.measureText(l.str).width / 100
    const n = Array.from(l.str).length
    if (!ratio || !n) continue
    const fitted = clamp(l.w / ratio, l.size * 0.86, l.size * 1.08)
    if (Math.abs(l.w - l.size * ratio) > 0.05 * l.w) l.size = fitted
    l.tracking = clamp((l.w - l.size * ratio) / n, -l.size * 0.08, l.size * 0.18)
  }
}
export function placePageText(
  graph: SceneGraph,
  slide: SceneNode,
  line: PageLine,
  x: number,
  y: number,
  scale: number
) {
  const size = line.size * scale
  graph.createNode('TEXT', slide.id, {
    name: line.str.trim().slice(0, 120),
    text: line.str,
    fontFamily: line.family,
    fontWeight: line.weight,
    italic: line.italic,
    fontSize: size,
    x: x + line.px * scale,
    y: y + line.py * scale - size * line.baseline,
    width: line.w * scale,
    height: size * 1.12,
    textAutoResize: 'WIDTH_AND_HEIGHT',
    lineHeight: { unit: 'PERCENT', value: 112 },
    letterSpacing: { unit: 'PIXELS', value: line.tracking * scale },
    fills: [{ ...colorToFill(line.ink.hex, graph.documentColorSpace), opacity: line.ink.alpha }]
  })
}
