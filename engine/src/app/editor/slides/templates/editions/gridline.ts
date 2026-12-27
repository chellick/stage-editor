import type { DeckTheme } from '@/app/editor/slides/themes/presets'

import { compose } from './compose'

/** Margins 72, columns 126, gutters 24. The 12 columns are also the worked example. */
export function gridline(theme: DeckTheme) {
  const { copy: c, pages, page, title: h, text: t, rule: r } = compose(theme)
  const x = (i: number) => 72 + 150 * i
  const w = (n: number) => 150 * n - 24
  const name = c('Модульная сетка', 'Modular grid')
  const rows = [c('Поля', 'Margins'), c('Колонки', 'Columns'), c('Интервалы', 'Gutters')]

  h('Raster', 44, 0, 1800, 410)
  t(c('Практикум по типографике', 'Typography workshop'), 76, 581, w(6), 40)
  t('№ 01', x(9), 581, w(3), 40, 'ink', 'body2', 'RIGHT')
  for (let i = 0; i < 12; i++) r(x(i), 733, w(1), 277, i < 8 ? 'ink' : 'paper')
  page('cover', c('Типографический плакат', 'Typography poster'), 'accent')

  t('01', x(0), 66, 210, 46, 'accent')
  h(name, x(3) - 8, 48, w(9), 120)
  for (const [i, label] of rows.entries()) {
    const top = 324 + i * 222
    r(x(0), top, w(12))
    t('0' + (i + 1), x(0), top + 48, 200, 38, 'accent')
    h(label, x(3), top + 28, w(6), 96)
    t(['72 px', '12 × 126 px', '24 px'][i], x(9), top + 48, w(3), 47, 'ink', 'body2', 'RIGHT')
  }
  page('contents', c('Оглавление с параметрами', 'Contents and specifications'))

  for (let i = 0; i < 12; i++) {
    r(x(i), 70, w(1), 760, 'accent', 0.17)
    t(String(i + 1).padStart(2, '0'), x(i) + 10, 92, 102, 24)
  }
  h('12', x(0), 170, w(6), 462)
  t(c('колонок', 'columns'), x(6), 562, w(6), 88)
  r(x(0), 886, w(12))
  t('1920 × 1080', x(0), 924, w(5), 47)
  t('126 + 24', x(8), 924, w(4), 47, 'ink', 'body2', 'RIGHT')
  page('grid', c('Двенадцать колонок', 'Twelve columns'))

  h(c('Аа', 'Aa'), 32, 24, w(7) + 32, 622, 'paper')
  t('Inter Tight', x(0), 884, w(6), 70, 'paper')
  const glyphs = c('АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ')
  for (const [i, letter] of Array.from(glyphs).entries()) {
    t(
      letter,
      x(7) + (i % 6) * 121,
      142 + Math.floor(i / 6) * 123,
      106,
      65,
      'paper',
      'body',
      'CENTER'
    )
  }
  page('glyphs', c('Шрифтовой образец', 'Type specimen'), 'ink')

  h(c('Кегль', 'Type size'), 66, 46, w(9), 124)
  t('px', x(10), 92, w(2), 38, 'muted', 'body3', 'RIGHT')
  for (const [index, [y, size]] of [
    [276, 132],
    [506, 88],
    [692, 58],
    [846, 38]
  ].entries()) {
    r(72, y, w(12))
    t('0' + (index + 1), 72, y + 36, w(2), 34, 'accent')
    h(c('Интервал', 'Spacing'), x(3), y + 22, w(7), size)
    t(String(size), x(10), y + 36, w(2), 38, 'ink', 'body2', 'RIGHT')
  }
  page('scale', c('Иерархия заголовков', 'Type scale'))

  h('8', 46, 24, w(4), 392)
  h('+', x(4), 44, w(3), 342, 'accent')
  h('4', x(8), 24, w(4), 392)
  r(72, 636, w(8), 58)
  r(x(8), 636, w(4), 58, 'accent')
  t(c('Заголовок и текст', 'Heading and body'), 72, 760, w(8), 64)
  t(c('Подпись', 'Caption'), x(8), 760, w(4), 64)
  page('ratio', c('Разделение пространства', 'Column ratios'))

  h(c('Пауза', 'Pause'), 56, 30, 1728, 302)
  r(72, 862, w(12), 4)
  t(
    c(
      'Оставьте место между заголовком и выводом.',
      'Leave room between a headline and its conclusion.'
    ),
    72,
    916,
    w(11),
    46
  )
  page('space', c('Разделитель с паузой', 'Space divider'), 'accent')

  t(c('Выравнивание', 'Alignment'), 72, 62, w(8), 48)
  for (const [i, align] of (['LEFT', 'CENTER', 'RIGHT'] as const).entries()) {
    const left = x(4 * i)
    r(left, 236, w(4), 3)
    t(['01', '02', '03'][i], left, 262, w(4), 29, 'accent', 'body3', align)
    for (const [j, n] of [1, 0.72, 0.84, 0.68, 0.9, 0.51].entries()) {
      const width = n * w(4)
      r(left + ((w(4) - width) * i) / 2, 376 + j * 65, width, 39)
    }
    t(
      [c('Слева', 'Left'), c('По центру', 'Centre'), c('Справа', 'Right')][i],
      left,
      864,
      w(4),
      42,
      'ink',
      'body2',
      align
    )
  }
  page('alignment', c('Сравнение в три колонки', 'Three-column comparison'))

  t('01 — 03', 72, 60, w(5), 32)
  h(c('Одно слово.', 'One word.'), 62, 204, w(12), 153)
  h(c('Два размера.', 'Two sizes.'), 62, 398, w(12), 153, 'accent')
  h(c('Три плаката.', 'Three posters.'), 62, 592, w(12), 153)
  t(c('Задание', 'Exercise'), x(8), 945, w(4), 38, 'ink', 'body3', 'RIGHT')
  page('exercise', c('Задание в три строки', 'Three-line brief'))

  for (let i = 0; i < 12; i++) r(x(i), 72, w(1), 180, i === 11 ? 'accent' : 'ink')
  t(c('Типографика', 'Typography'), 72, 306, w(6), 44)
  t('Raster     /     01', x(6), 306, w(6), 44, 'ink', 'body2', 'RIGHT')
  h(c('Разбор', 'Critique'), 48, 510, 1818, 350)
  page('final', c('Финальный плакат', 'Closing poster'))
  return pages
}
