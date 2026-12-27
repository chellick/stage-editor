import type { DeckTheme } from '@/app/editor/slides/themes/presets'

import { compose } from './compose'

export function court(theme: DeckTheme) {
  const { copy: c, pages, page, text: t, title: h, rule: r, dot: d, chart } = compose(theme)
  const service = c('Подача', 'Serve')
  const locations = [
    c('По центру', 'Down the T'),
    c('В корпус', 'At the body'),
    c('По ширине', 'Out wide')
  ]
  const names = [c('Игрок А', 'Player A'), c('Игрок Б', 'Player B')]
  function plan(x: number, y: number, width: number, line = 4) {
    const height = width * 0.46
    const inside = height * 0.125
    r(x, y, width, height, 'mist')
    for (const dy of [0, inside, height - inside, height]) r(x, y + dy, width, line)
    for (const dx of [0, width]) r(x + dx, y, line, height + line)
    r(x + width / 2, y - height * 0.05, line * 2, height * 1.1, 'accent')
    for (const dx of [width * 0.23, width * 0.77]) r(x + dx, y + inside, line, height - 2 * inside)
    r(x + width * 0.23, y + height / 2, width * 0.54, line)
  }
  function mark(title: string, index: number) {
    t('Centre Court', 72, 54, 560, 31, 'accent', 'h3')
    t(title, 623, 54, 700, 29, 'ink', 'note', 'CENTER')
    t(String(index).padStart(2, '0'), 1437, 50, 403, 34, 'ink', 'h3', 'RIGHT')
  }
  plan(922, 338, 919)
  d(1510, 484, 103)
  h('Centre\nCourt', 58, 269, 852, 217)
  t(c('Теннис    /    Разбор игры', 'Tennis    /    Match analysis'), 76, 62, 1360, 35)
  t(c('СЕТ   01', 'SET   01'), 76, 946, 607, 33, 'accent')
  page('cover', c('Спортивная обложка', 'Sports cover'))

  mark(c('Счёт', 'Score'), 2)
  h('6', 127, 131, 576, 530, 'accent', 'CENTER')
  h('4', 1205, 131, 576, 530, 'ink', 'CENTER')
  d(960, 377, 25, 'ink')
  d(960, 501, 25, 'ink')
  names.forEach((v, i) => t(v, 127 + 1078 * i, 856, 576, 48, 'ink', 'body', 'CENTER'))
  page('score', c('Счёт по сетам', 'Set score'))

  mark(service, 3)
  h(c('Куда подавать?', 'Where to serve?'), 61, 157, 1750, 111)
  plan(75, 386, 1190)
  locations.forEach((_, i) => {
    d(755 + i * 82, 633 - i * 65, 31)
    t(String(i + 1), 723 + i * 82, 612 - i * 65, 64, 28, 'paper', 'h3', 'CENTER')
    d(1370, 468 + i * 162, 10)
    t(locations[i], 1410, 436 + i * 162, 447, 42)
  })
  page('zones', c('Тактическая схема', 'Tactics board'))

  mark(c('Первая подача', 'First serve'), 4)
  h(c('Попадания', 'First serves in'), 63, 166, 1580, 107)
  for (let i = 0; i < 30; i++)
    d(120 + (i % 10) * 99, 443 + Math.floor(i / 10) * 109, 34, i < 21 ? 'accent' : 'subtle')
  h('70%', 1108, 390, 730, 215, 'accent', 'RIGHT')
  t(c('21 из 30 попыток', '21 of 30 attempts'), 75, 852, 1490, 52)
  page('ratio', c('Доля в точках', 'Dot matrix'))

  mark(c('Точность', 'Accuracy'), 5)
  h(c('Подача по зонам', 'Serve placement'), 63, 144, 1770, 106)
  chart(
    'column',
    66,
    319,
    1119,
    627,
    locations,
    [
      [c('Попадания', 'In'), [8, 7, 6], 'accent'],
      [c('Ошибки', 'Out'), [2, 3, 4], 'muted']
    ],
    true
  )
  h('8 / 10', 1280, 415, 564, 124, 'accent')
  t(
    c(
      'Чаще всего мяч\nпопадал в корт при\nподаче по центру.',
      'The highest success\nrate came on serves\ndown the T.'
    ),
    1290,
    622,
    545,
    40
  )
  page('serves', c('Группы столбцов', 'Grouped columns'))

  h(c('Приём', 'Return'), 64, 115, 1710, 257, 'paper')
  r(78, 539, 1759, 7, 'paper')
  d(1450, 539, 126, 'paper')
  t(c('Вторая часть тренировки', 'Second half of practice'), 80, 881, 1560, 48, 'paper')
  page('part', c('Разделитель', 'Section divider'), 'accent')

  mark(c('Позиция', 'Position'), 7)
  const spots = [c('За линией', 'Behind the line'), c('Внутри корта', 'Inside the court')]
  spots.forEach((name, i) => {
    const x = 118 + i * 894
    plan(x, 327, 754)
    d(x + (i ? 83 : -42), 628, 29)
    t(name, x, 777, 755, 45, 'ink', 'body', 'CENTER')
  })
  page('compare', c('Две позиции', 'Two positions'))

  mark(c('Розыгрыш', 'Rally'), 8)
  plan(183, 167, 1555)
  const bounce = [
    [0.1, 0.69],
    [0.85, 0.22],
    [0.17, 0.26],
    [0.92, 0.75]
  ]
  bounce.forEach(([x, y], i) => {
    d(183 + x * 1555, 167 + y * 715, 36)
    t(String(i + 1), 148 + x * 1555, 144 + y * 715, 70, 31, 'paper', 'h3', 'CENTER')
  })
  t(
    c('Четыре удара с задней линии', 'Four shots from the baseline'),
    80,
    955,
    1760,
    36,
    'ink',
    'body',
    'CENTER'
  )
  page('rally', c('Последовательность действий', 'Sequence'))

  mark(c('План занятия', 'Session plan'), 9)
  h(c('45 мин', '45 min'), 57, 167, 1744, 188)
  const exercise = [c('Разминка', 'Warm-up'), service, c('Приём', 'Return')]
  exercise.forEach((v, i) => {
    const x = 78 + 590 * i
    r(x, 624, 556, 5, 'accent')
    t(v, x, 661, 555, 51)
    t(['10′', '20′', '15′'][i], x, 816, 555, 85, 'accent', 'h1')
  })
  page('plan', c('План тренировки', 'Practice plan'))

  d(955, 345, 210)
  h(c('Снова на корт', 'Back on court'), 56, 679, 1808, 139, 'ink', 'CENTER')
  t('Centre Court', 75, 942, 1770, 36, 'muted', 'body', 'CENTER')
  page('end', c('Финал', 'Final slide'))
  return pages
}
