import type { DeckTheme } from '@/app/editor/slides/themes/presets'

import { compose } from './compose'

export function lab(theme: DeckTheme) {
  const { copy: c, pages, page, text: t, title: h, rule: r, dot: d, chart, table } = compose(theme)
  const lab = 'Vision Lab'
  const note = c('Модельные данные', 'Sample data')
  const ms = c('мс', 'ms')
  function running(n: string) {
    t(lab, 76, 45, 430, 29, 'accent', 'h3')
    t(c('Обработка видео', 'Video processing'), 630, 48, 680, 27)
    t(n + '   /   10', 1500, 48, 344, 27, 'ink', 'note', 'RIGHT')
    r(76, 110, 1768)
  }
  function field(x: number, y: number, step: number) {
    for (let i = 0; i < 9; i++)
      for (let j = 0; j < 9; j++) {
        const radius = step * (0.07 + (0.38 * (1 + Math.cos(Math.hypot(i - 2, j - 6) * 1.25))) / 2)
        d(x + step * i, y + step * j, radius)
      }
  }
  field(1044, 161, 96)
  t(c('ИССЛЕДОВАНИЕ     /     01', 'RESEARCH     /     01'), 76, 66, 780, 29)
  h(lab, 64, 342, 953, 184)
  t(c('Как ускорить анализ видео', 'Faster video analysis'), 77, 581, 900, 56)
  t(note, 76, 958, 800, 28, 'muted')
  page('cover', c('Обложка исследования', 'Research cover'))

  running('02')
  h(c('Успеть за кадром', 'Keeping up with video'), 68, 175, 1800, 127)
  t(
    c(
      'Камера снимает 25 кадров в секунду.\nСколько времени есть на каждый?',
      'The camera captures 25 frames a second.\nHow much time do we have per frame?'
    ),
    76,
    398,
    1550,
    48
  )
  h('1 000 ÷ 25', 62, 632, 1010, 177)
  h('40 ' + ms, 1110, 630, 720, 180, 'accent', 'RIGHT')
  page('question', c('Вопрос и формула', 'Question and formula'))

  running('03')
  h(c('Что измеряем', 'What we measure'), 72, 183, 1700, 114)
  const steps = [
    c('Декодирование', 'Decoding'),
    c('Модель', 'Inference'),
    c('Постобработка', 'Postprocessing')
  ]
  const spans = [10, 30, 8]
  let start = 76
  for (const [i, duration] of spans.entries()) {
    const width = duration * 36
    r(start, 494, width - 8, 157, i === 1 ? 'accent' : 'subtle')
    t(duration + ' ' + ms, start + 24, 540, width - 50, 44, i === 1 ? 'paper' : 'ink', 'h2')
    t(steps[i], start, 682, width - 5, 31)
    start += width
  }
  t(
    c(
      'Один кадр занимает 48 мс. Модель отнимает больше половины времени.',
      'One frame takes 48 ms. Inference accounts for more than half of that.'
    ),
    76,
    891,
    1710,
    38
  )
  page('timeline', c('Хронометраж этапов', 'Time breakdown'))

  running('04')
  h(c('Два режима', 'Two settings'), 74, 170, 1650, 120)
  for (const [i, n] of [640, 512].entries()) {
    const x = 76 + i * 902
    r(x, 398, 865, 530, i ? 'accent' : 'mist')
    const color = i ? 'paper' : 'ink'
    t(i ? c('ТЕСТ', 'TEST') : c('БАЗА', 'BASELINE'), x + 40, 436, 765, 27, color)
    h(n + ' × ' + n, x + 32, 574, 790, 119, color)
    t(c('Размер входного изображения', 'Input image size'), x + 40, 830, 750, 31, color)
  }
  page('comparison', c('Условия эксперимента', 'Experiment settings'))

  running('05')
  h(c('Задержка по этапам', 'Latency by stage'), 70, 150, 1660, 105)
  chart(
    'bar',
    62,
    346,
    1192,
    588,
    steps,
    [
      ['640 px', spans, 'muted'],
      ['512 px', [10, 17, 7], 'accent']
    ],
    true
  )
  h('−14 ' + ms, 1320, 470, 533, 110, 'accent')
  t(
    c('Выигрыш на кадр\nпри меньшем входе', 'Time saved per frame\nwith a smaller input'),
    1330,
    652,
    510,
    37
  )
  page('latency', c('Горизонтальные столбцы', 'Grouped bars'))

  running('06')
  h(c('Точность детектора', 'Detection accuracy'), 71, 172, 1740, 108)
  table(76, 378, 1768, 434, [
    [c('Вход', 'Input'), 'AP', 'AP50', c('Кадр', 'Frame time')],
    ['640 × 640', '46.3', '68.2', '48 ' + ms],
    ['512 × 512', '45.8', '67.6', '34 ' + ms],
    ['384 × 384', '42.1', '64.0', '28 ' + ms]
  ])
  t(
    c(
      'Уменьшение входа до 512 пикселей стоит 0,5 пункта AP.',
      'Reducing the input to 512 pixels costs 0.5 AP.'
    ),
    76,
    890,
    1730,
    36
  )
  page('table', c('Таблица экспериментов', 'Results table'))

  h('34 ' + ms, 50, 146, 1760, 351, 'paper')
  r(76, 656, 1768, 3, 'paper')
  t(
    c('Остаётся 6 мс до следующего кадра.', 'Six milliseconds to spare before the next frame.'),
    76,
    729,
    1670,
    63,
    'paper'
  )
  page('result', c('Ключевой результат', 'Key finding'), 'accent')

  running('08')
  h(c('Где теряем точность', 'Where accuracy drops'), 70, 173, 1780, 108)
  for (let i = 0; i < 3; i++) {
    const x = 76 + i * 600
    r(x, 380, 566, 410, 'mist')
    const n = [120, 65, 21][i]
    d(x + 283, 585, n)
    t(['256 px', '128 px', '32 px'][i], x, 836, 245, 31)
    h(['−0.1', '−0.4', '−1.0'][i] + ' AP', x + 205, 824, 358, 44, 'accent', 'RIGHT')
  }
  page('scale', c('Сравнение трёх групп', 'Three groups'))

  running('09')
  h(c('Следующий\nтест', 'Next test'), 68, 183, 800, 118)
  const next = [
    c('Снять вечернюю серию', 'Record a night sequence'),
    c('Разметить малые объекты', 'Label small objects'),
    c('Повторить замер AP', 'Measure AP again')
  ]
  next.forEach((value, i) => {
    r(888, 224 + i * 231, 956, 2)
    t('0' + (i + 1), 888, 270 + i * 231, 86, 32, 'accent')
    t(value, 984, 262 + i * 231, 845, 47)
  })
  page('next', c('План работы', 'Next steps'))

  h(c('Вопросы?', 'Questions?'), 62, 326, 1280, 199)
  field(1400, 346, 48)
  t(note, 76, 968, 650, 26, 'muted')
  t(lab, 1230, 958, 614, 36, 'accent', 'h3', 'RIGHT')
  page('end', c('Завершение доклада', 'Closing slide'))
  return pages
}
