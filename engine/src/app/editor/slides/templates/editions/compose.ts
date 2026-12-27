import { locale } from '@open-pencil/vue/i18n'

import { palette, textWith, type DeckTheme } from '@/app/editor/slides/themes/presets'

import type { Design, Part } from '../designs'
import type { Photograph } from './photographs'

type Text = Extract<Part, { type: 'TEXT' }>
type Color = 'paper' | 'ink' | 'accent' | 'muted' | 'subtle' | 'mist'
type Face = 'title' | 'h1' | 'h2' | 'h3' | 'body' | 'body2' | 'body3' | 'note'

/** One source of geometry for the slide, its picker thumbnail and theme overrides. */
export function compose(theme: DeckTheme) {
  const russian = locale.get() === 'ru'
  const copy = (ru: string, en: string) => (russian ? ru : en)
  const pages: Design[] = []
  let parts: Part[] = []

  function page(id: string, title: string, paper: Color = 'paper') {
    pages.push({ id, title, parts, paper })
    parts = []
  }

  function text(
    value: string,
    x: number,
    y: number,
    width: number,
    size = 28,
    color: Color = 'ink',
    style: Face = 'body3',
    align: Text['align'] = 'LEFT'
  ) {
    const face = textWith(theme, style)
    const height = ((size * face.line) / 100) * value.split('\n').length
    parts.push({
      type: 'TEXT',
      value,
      x,
      y,
      width,
      height,
      style,
      color,
      scale: size / face.size,
      align
    })
  }

  function title(
    value: string,
    x: number,
    y: number,
    width: number,
    size: number,
    color: Color = 'ink',
    align: Text['align'] = 'LEFT'
  ) {
    text(value, x, y, width, size, color, size >= 96 ? 'title' : 'h1', align)
  }

  function rule(
    x: number,
    y: number,
    width: number,
    height = 2,
    color: Color = 'ink',
    opacity = 1
  ) {
    parts.push({ type: 'RECTANGLE', x, y, width, height, color, opacity, radius: 0 })
  }

  function photo(image: Photograph, x: number, y: number, width: number, height: number) {
    parts.push({ type: 'RECTANGLE', x, y, width, height, color: 'mist', radius: 0, image })
  }
  function dot(cx: number, cy: number, radius: number, color: Color = 'accent', opacity = 1) {
    parts.push({
      type: 'ELLIPSE',
      x: cx - radius,
      y: cy - radius,
      width: radius * 2,
      height: radius * 2,
      radius: 0,
      color,
      opacity
    })
  }
  function chart(
    kind: Extract<Part, { type: 'CHART' }>['chart']['kind'],
    x: number,
    y: number,
    width: number,
    height: number,
    labels: string[],
    series: [string, number[], Color][],
    values = false,
    slices?: Color[]
  ) {
    parts.push({
      type: 'CHART',
      x,
      y,
      width,
      height,
      chart: {
        kind,
        title: '',
        labels,
        series: series.map(([name, data, color]) => ({
          name,
          values: data,
          color: palette(theme, color)
        })),
        style: {
          legend: series.length > 1 || kind === 'donut' || kind === 'pie',
          grid: true,
          markers: true,
          format: 'number',
          values,
          ...(slices && { colors: slices.map((key) => palette(theme, key)) })
        }
      }
    })
  }
  function table(x: number, y: number, width: number, height: number, rows: string[][]) {
    parts.push({
      type: 'TABLE',
      x,
      y,
      width,
      height,
      table: {
        rows,
        header: true,
        banded: false,
        lines: 'rows',
        align: 'auto',
        fontSize: 31,
        color: palette(theme, 'subtle')
      }
    })
  }
  return { copy, pages, page, text, title, photo, rule, dot, chart, table }
}
