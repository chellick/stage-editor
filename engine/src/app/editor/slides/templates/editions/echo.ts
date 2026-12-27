import type { DeckTheme } from '@/app/editor/slides/themes/presets'

import { compose } from './compose'

export function echo(theme: DeckTheme) {
  const { copy: c, pages, page, text: t, title: h, rule: r, dot: d } = compose(theme)
  const venue = c('Зал 02', 'Hall 02')
  const description = c('Вечер электронной музыки', 'An evening of electronic music')
  const names = ['Delta', 'Mira', 'June', 'Orbit']
  const times = ['20:00', '21:00', '22:00', '23:00']
  function wave(x: number, y: number, width: number, level: number, count: number, start = 0) {
    for (let i = 0; i < count; i++) {
      const weight = 0.11 + 0.89 * Math.pow(Math.sin(i * 0.128 + start), 2)
      const amplitude = level * weight * (0.67 + 0.33 * Math.sin(i * 2.9 + 0.3))
      r(x + (i * width) / count, y - amplitude, (width / count) * 0.65, amplitude * 2, 'accent')
    }
  }
  function mark(n: string) {
    d(96, 80, 13)
    t('Echo', 125, 55, 462, 33, 'ink', 'h3')
    t(n + '    /    10', 1400, 55, 440, 29, 'muted', 'note', 'RIGHT')
  }
  h('Echo', 60, 4, 1260, 325)
  t('18.09', 1340, 61, 491, 82, 'accent', 'h2', 'RIGHT')
  t('20:00 – 00:00', 1230, 193, 600, 38, 'ink', 'body2', 'RIGHT')
  wave(77, 641, 1778, 248, 82)
  t(description, 77, 948, 1280, 38)
  t(venue, 1450, 948, 384, 38, 'ink', 'body2', 'RIGHT')
  page('cover', c('Афиша', 'Poster'))

  mark('02')
  h(c('Четыре сета.\nОдна сцена.', 'Four sets.\nOne stage.'), 68, 224, 1780, 177)
  t(
    c(
      'Каждый музыкант начинает свой сет\nс последнего звука предыдущего.',
      'Each artist opens their set with the\nlast sound of the previous performance.'
    ),
    900,
    775,
    940,
    43
  )
  page('concept', c('Идея события', 'Concept'))

  t(c('ПРОГРАММА', 'LINEUP'), 80, 65, 544, 29, 'paper')
  for (const [i, name] of names.entries()) {
    const top = 151 + i * 215
    r(80, top, 1760, 3, 'paper')
    h(name, 70, top + 9, 990, 128, 'paper')
    t(times[i], 1280, top + 32, 547, 88, 'paper', 'body', 'RIGHT')
  }
  page('lineup', c('Программа и время', 'Running order'), 'accent')

  mark('04')
  h('Mira', 65, 194, 1150, 267)
  wave(1155, 491, 672, 298, 41, 1.2)
  t(
    c('Модульный синтезатор\nи полевые записи', 'Modular synth\nand field recordings'),
    82,
    587,
    900,
    56
  )
  t('21:00   —   22:00', 83, 917, 1310, 40, 'accent')
  page('artist', c('Портрет участника', 'Artist profile'))

  mark('05')
  h(c('Откуда берётся звук', 'Sources of sound'), 70, 166, 1780, 110)
  const sounds = [c('Поезд', 'Train'), c('Ветер', 'Wind'), c('Голоса', 'Voices')]
  sounds.forEach((s, i) => {
    const x = 80 + 594 * i
    r(x, 392, 562, 412, 'mist')
    wave(x + 35, 598, 495, 150, 29 - i * 7, i)
    t(s, x, 847, 380, 46)
    t('0' + (i + 1), x + 380, 850, 180, 34, 'muted', 'note', 'RIGHT')
  })
  page('sounds', c('Три звуковых фрагмента', 'Three samples'))

  mark('06')
  r(184, 242, 1552, 68, 'mist')
  t(c('СЦЕНА', 'STAGE'), 223, 257, 1480, 26, 'ink', 'note', 'CENTER')
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 8; j++) {
      d(370 + j * 168, 415 + i * 131, 36, i === 1 && j === 3 ? 'accent' : 'subtle')
    }
  t(c('Ряд 2   /   Место 4', 'Row 2   /   Seat 4'), 80, 925, 1760, 37, 'accent', 'body', 'CENTER')
  page('seating', c('Схема зала', 'Seating plan'))

  mark('07')
  h(c('Билет', 'Ticket'), 70, 146, 1530, 136)
  r(80, 378, 1760, 513, 'ink')
  h('Echo', 129, 392, 960, 186, 'paper')
  t('18.09    /    20:00', 144, 737, 900, 65, 'paper')
  for (let i = 0; i < 34; i++) r(1234 + i * 16, 451, 4 + ((i * 7) % 10), 362, 'paper')
  page('ticket', c('Макет билета', 'Ticket design'))

  mark('08')
  h(c('Время входа', 'Doors open'), 78, 225, 1642, 86)
  h('19:30', 53, 308, 1790, 396, 'accent')
  t(
    c('Займите место до начала первого сета.', 'Find your seat before the first set.'),
    82,
    918,
    1600,
    41
  )
  page('clock', c('Объявление', 'Announcement'))

  mark('09')
  h(c('Команда', 'Crew'), 72, 178, 777, 121)
  const credits = [
    c('Звук', 'Sound'),
    c('Свет', 'Lighting'),
    c('Видео', 'Video'),
    c('Сцена', 'Stage')
  ]
  credits.forEach((role, i) => {
    const y = 219 + i * 182
    r(817, y, 1015, 2, 'muted')
    t(role, 820, y + 39, 411, 42, 'muted')
    t(['Wave Room', 'Loop', 'Frame 24', 'Side A'][i], 1250, y + 23, 582, 61, 'ink', 'h2', 'RIGHT')
  })
  page('credits', c('Титры', 'Credits'))

  wave(80, 287, 1760, 222, 70, 2)
  h(c('До встречи', 'See you there'), 61, 592, 1800, 215)
  t('18.09    /    ' + venue, 82, 938, 1440, 38)
  page('end', c('Финальный экран', 'Closing poster'))
  return pages
}
