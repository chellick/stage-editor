import { locale } from '@open-pencil/vue/i18n'

import { textWith, type DeckTheme } from '@/app/editor/slides/themes/presets'

import type { Design, Part } from './designs'
import { compose } from './editions/compose'

type Copy = Extract<Part, { type: 'TEXT' }>
type Face = 'title' | 'h1' | 'h2' | 'h3' | 'body' | 'body2' | 'body3'
type Ink = 'ink' | 'muted'

/**
 * A small visual essay, also usable one spread at a time. Both editions use the same
 * 1920 × 1080 grid, an outer margin of 96 and replaceable media with square corners.
 * Lettering remains live Inter linked to the deck's text and paint roles.
 */
export function essentials(theme: DeckTheme): Design[] {
  const russian = locale.get() === 'ru'
  const copy = (en: string, ru: string) => (russian ? ru : en)
  const project = copy('After dark', 'Ночной город')
  const editions: Design[] = []
  let parts: Part[] = []

  function finish(id: string, title: string) {
    editions.push({ id: 'essentials-' + id, title, parts, paper: 'paper' })
    parts = []
  }

  function text(
    value: string,
    x: number,
    y: number,
    width: number,
    style: Face = 'body3',
    color: Ink = 'ink',
    size?: number,
    align: Copy['align'] = 'LEFT'
  ) {
    const face = textWith(theme, style)
    const scale = size === undefined ? 1 : size / face.size
    const height = (face.size * scale * face.line) / 100
    parts.push({ type: 'TEXT', value, x, y, width, height, style, color, scale, align })
  }

  function folio(value: string, x: number, y: number, right = 1824) {
    text(value, x, y, right - x, 'body3', 'muted', 24, 'RIGHT')
  }

  function rule(x: number, y: number, width: number) {
    parts.push({
      type: 'RECTANGLE',
      x,
      y,
      width,
      height: 2,
      radius: 0,
      color: 'ink',
      opacity: 0.36
    })
  }

  function photo(
    x: number,
    y: number,
    width: number,
    height: number,
    tone: 'mist' | 'subtle' = 'mist'
  ) {
    parts.push({
      type: 'RECTANGLE',
      placeholder: true,
      x,
      y,
      width,
      height,
      radius: 0,
      color: tone
    })
  }

  // Masthead above an uninterrupted full-width panorama.
  text(copy('Urban studies', 'Городские исследования'), 96, 56, 960)
  folio(copy('Field journal    /    01', 'Полевой журнал    /    01'), 1136, 56)
  text(project, 84, 108, 1752, 'title', 'ink', russian ? 218 : 262)
  photo(0, 440, 1920, 504)
  text(copy('A walk along the river', 'Прогулка вдоль реки'), 96, 980, 1104, 'body2')
  folio('09   /   2026', 1408, 984)
  finish('cover', copy('Panoramic cover', 'Панорамная обложка'))

  // The indented second line leaves a diagonal of white space.
  text(copy('Research question', 'Вопрос исследования'), 96, 80, 900, 'body2')
  folio('01   /   03', 1400, 84)
  rule(96, 156, 1728)
  text(copy('Where do we walk', 'Где мы гуляем'), 88, 268, 1680, 'title', 'ink', 168)
  text(copy('after sunset?', 'после заката?'), 344, 478, 1488, 'title', 'ink', 180, 'RIGHT')
  text(copy('Hypothesis', 'Гипотеза'), 96, 918, 432, 'body2', 'muted')
  text(
    copy('Light matters more than distance.', 'Свет важнее длины маршрута.'),
    560,
    904,
    1264,
    'h2'
  )
  finish('question', copy('Research question', 'Исследовательский вопрос'))

  // Site record with a 4:3 field photograph and an independent metadata rail.
  text(copy('Site   /   03', 'Точка   /   03'), 96, 96, 568, 'body2', 'muted')
  text(copy('Riverside', 'У реки'), 92, 198, 616, 'title', 'ink', 116)
  text(copy('An evening walk', 'Вечерняя прогулка'), 96, 368, 612, 'body')
  const metadata = [
    [copy('Location', 'Место'), copy('North bank', 'Северный берег')],
    [copy('Date', 'Дата'), '14.09.2026'],
    [copy('Time', 'Время'), '20:30 – 21:15']
  ]
  for (const [i, [key, value]] of metadata.entries()) {
    const y = 570 + i * 102
    rule(96, y, 600)
    text(key, 96, y + 28, 192, 'body2', 'muted')
    text(value, 304, y + 28, 392, 'body2', 'ink', 30, 'RIGHT')
  }
  photo(784, 96, 1040, 780)
  text(copy('View from the footbridge', 'Вид с пешеходного моста'), 784, 908, 856, 'body2')
  folio('03A', 1656, 912)
  finish('field', copy('Field notes', 'Полевые заметки'))

  // Review a clip without covering any of its 16:9 picture with annotations.
  text(copy('The crossing', 'Переход'), 96, 72, 1264, 'h1', 'ink', 80)
  folio(copy('01:24   /   25 fps', '01:24   /   25 к/с'), 1400, 110)
  photo(96, 228, 1152, 648)
  const cues = [
    ['00:00', copy('Wide shot', 'Общий план'), copy('Approach to the bridge', 'Подход к мосту')],
    ['00:28', copy('Tracking shot', 'В движении'), copy('Along the railing', 'Вдоль перил')],
    [
      '01:02',
      copy('Close-up', 'Крупный план'),
      copy('Reflections in the water', 'Отражения в воде')
    ]
  ]
  for (const [i, [time, title, note]] of cues.entries()) {
    const y = 228 + i * 224
    rule(1320, y, 504)
    text(time, 1320, y + 22, 504, 'body3', 'muted')
    text(title, 1320, y + 72, 504, 'h2')
    text(note, 1320, y + 144, 504, 'body2', 'muted')
  }
  text(copy('Video   /   Take 02', 'Видео   /   Дубль 02'), 96, 916, 1152, 'body2', 'muted')
  finish('video', copy('Video with timecodes', 'Видео с таймкодами'))

  // Matched image heights. The detail is a separate square image, never a fake zoom.
  text(copy('Light on the water', 'Свет на воде'), 96, 80, 1472, 'h1', 'ink', 80)
  folio('A   /   B', 1632, 120)
  photo(96, 236, 1056, 594)
  photo(1230, 236, 594, 594, 'subtle')
  text(copy('A    Wide shot', 'A    Общий план'), 96, 872, 800, 'h3')
  folio('1×', 944, 880, 1152)
  text(copy('B    Detail', 'B    Деталь'), 1230, 872, 440, 'h3')
  folio('4×', 1696, 880)
  text(copy('The river at dusk', 'Река в сумерках'), 96, 940, 976, 'body2', 'muted')
  text(copy('A single reflection', 'Отражение фонаря'), 1230, 940, 594, 'body2', 'muted')
  finish('detail', copy('Wide shot and detail', 'Общий план и деталь'))

  // Six standard 16:9 frames, each captioned outside its crop.
  text(copy('Sequence 01', 'Сцена 01'), 96, 64, 1000, 'h1')
  folio(copy('Camera A   /   00:30', 'Камера A   /   00:30'), 1256, 90)
  const shots = [
    copy('Street', 'Улица'),
    copy('Corner', 'Поворот'),
    copy('Stairs', 'Лестница'),
    copy('Pier', 'Причал'),
    copy('Bridge', 'Мост'),
    copy('River', 'Река')
  ]
  for (const [i, shot] of shots.entries()) {
    const x = 96 + (i % 3) * 592
    const y = i < 3 ? 188 : 608
    photo(x, y, 544, 306)
    text(shot, x, y + 328, 364, 'body2')
    folio('00:' + String(i * 5).padStart(2, '0'), x + 382, y + 332, x + 544)
  }
  finish('frames', copy('Storyboard', 'Раскадровка'))

  // A true 9:16 aperture centred between an opening title and the transcript.
  photo(690, 60, 540, 960)
  text(copy('Portrait film', 'Вертикальное видео'), 96, 104, 526, 'body2', 'muted')
  text(copy('One', 'Одна'), 88, 342, 538, 'title', 'ink', 136)
  text(copy('minute', 'минута'), 88, 518, 538, 'title', 'ink', 136)
  text('9:16   /   01:00', 96, 930, 526, 'body2', 'muted')
  text(copy('Voiceover', 'За кадром'), 1304, 654, 520, 'body2', 'muted')
  text(copy('“I come here', '«Я прихожу сюда,'), 1304, 722, 520, 'body', 'ink', 44)
  text(copy('to watch the city', 'чтобы увидеть,'), 1304, 794, 520, 'body', 'ink', 44)
  text(copy('light up.”', 'как зажгут свет».'), 1304, 866, 520, 'body', 'ink', 44)
  finish('portrait', copy('Vertical video', 'Вертикальное видео'))

  text(copy('In conversation', 'Разговор'), 96, 72, 1296, 'title', 'ink', 108)
  folio(copy('Interview   /   04', 'Интервью   /   04'), 1440, 134)
  const transcript = [
    [
      copy('Where do you start?', 'Где начало пути?'),
      copy('At the old station.', 'У старого вокзала.'),
      copy('I turn towards the river.', 'Я сворачиваю в сторону реки.')
    ],
    [
      copy('Why this route?', 'Почему этот путь?'),
      copy('I can see the entire street.', 'Я вижу всю улицу.'),
      copy('The shops stay open late.', 'Магазины открыты допоздна.')
    ],
    [
      copy('What would you add?', 'Чего не хватает?'),
      copy('A place to sit and rest', 'Скамейки, чтобы отдохнуть'),
      copy('halfway across the bridge.', 'на середине моста.')
    ]
  ]
  for (const [i, [question, first, last]] of transcript.entries()) {
    const y = 272 + i * 244
    rule(96, y, 1728)
    text('0' + (i + 1), 96, y + 42, 80, 'body2', 'muted')
    text(question, 192, y + 36, 570, 'h3')
    text(first, 832, y + 28, 992, 'body', 'ink', 52)
    text(last, 832, y + 110, 992, 'body', 'ink', 52)
  }
  finish('interview', copy('Interview', 'Интервью'))

  // Each bar is a separate layer. One hour occupies 192 px, with a 96 px half-hour.
  text(copy('Observation schedule', 'График наблюдений'), 96, 72, 1590, 'title', 'ink', 92)
  const sites = [
    copy('Station', 'Вокзал'),
    copy('Main street', 'Главная улица'),
    copy('Riverbank', 'Набережная'),
    copy('Footbridge', 'Мост'),
    copy('Square', 'Площадь')
  ]
  for (let i = 0; i < 7; i++) {
    text(
      String((18 + i) % 24).padStart(2, '0') + ':00',
      556 + i * 192,
      264,
      104,
      'body3',
      'muted',
      24,
      'CENTER'
    )
  }
  const slots = [
    [0, 3],
    [2, 4],
    [5, 4],
    [7, 3],
    [9, 3]
  ]
  for (const [i, [start, duration]] of slots.entries()) {
    const y = 328 + i * 124
    rule(96, y, 1728)
    text(sites[i], 96, y + 36, 448, 'h3')
    parts.push({
      type: 'RECTANGLE',
      x: 608 + start * 96,
      y: y + 46,
      width: duration * 96,
      height: 32,
      radius: 0,
      color: 'ink'
    })
  }
  rule(96, 948, 1728)
  finish('schedule', copy('Observation schedule', 'График наблюдений'))

  // A comparison that reads as one equation, with a baseline for all three values.
  text(copy('Pedestrians per hour', 'Пешеходов за час'), 96, 80, 1352, 'h1')
  folio(copy('Sample data', 'Пример данных'), 1512, 108)
  rule(96, 212, 1728)
  text('18', 78, 302, 408, 'title', 'ink', 280)
  text('→', 504, 358, 236, 'body', 'muted', 164, 'CENTER')
  text('42', 788, 302, 430, 'title', 'ink', 280)
  text('+24', 1232, 302, 596, 'title', 'ink', 280, 'RIGHT')
  text(copy('Before sunset', 'До заката'), 96, 704, 480, 'h3')
  text(copy('After sunset', 'После заката'), 800, 704, 404, 'h3')
  text(copy('Change', 'Разница'), 1320, 704, 504, 'h3', 'ink', 36, 'RIGHT')
  rule(96, 836, 1728)
  text(
    copy(
      'Measured from the same point on the bridge.',
      'Оба замера сделаны в одной точке на мосту.'
    ),
    96,
    896,
    1728,
    'body',
    'muted'
  )
  finish('delta', copy('Change in numbers', 'Разница показателей'))

  // Full-bleed vertical image and a quieter, inset landscape on the facing page.
  photo(0, 0, 840, 1080)
  photo(1008, 96, 816, 408, 'subtle')
  text(copy('Two shores', 'Два берега'), 1004, 588, 824, 'title', 'ink', 100)
  text(copy('On one side, a busy street.', 'На одном берегу шумная улица.'), 1008, 752, 816, 'body')
  text(copy('On the other, a quiet path.', 'На другом — тихая тропа.'), 1008, 814, 816, 'body')
  text(copy('Photos 04 and 05', 'Снимки 04 и 05'), 1008, 944, 816, 'body3', 'muted')
  finish('spread', copy('Photo essay', 'Фоторассказ'))

  // A colophon set like film credits, with ample room for individual names.
  text(copy('Credits', 'Титры'), 96, 80, 580, 'h1')
  const credits = [
    copy('Research', 'Исследование'),
    copy('Photography', 'Фотография'),
    copy('Editing', 'Монтаж')
  ]
  for (const [i, role] of credits.entries()) {
    const y = 88 + i * 122
    rule(768, y, 1056)
    text(role, 768, y + 38, 436, 'body2', 'muted')
    text(copy('Full name', 'Имя Фамилия'), 1232, y + 32, 592, 'h3', 'ink', 36, 'RIGHT')
  }
  text(project, 84, 572, 1752, 'title', 'ink', russian ? 216 : 252)
  rule(96, 914, 1728)
  text('studio@example.com', 96, 950, 904, 'body2')
  folio('2026', 1584, 954)
  finish('credits', copy('Project credits', 'Титры проекта'))
  return [...editions, ...observations(theme)]
}

/** Six editable, monochrome chart layouts for a field journal. */
function observations(theme: DeckTheme) {
  const { copy: c, pages, page, text: t, title: h, chart, rule: r } = compose(theme)
  const hour = ['18:00', '19:00', '20:00', '21:00', '22:00', '23:00']
  const people = c('Пешеходы', 'Walkers')
  const bike = c('Велосипеды', 'Bicycles')
  const sites = c('Парк|Мост|Площадь|Причал', 'Park|Bridge|Square|Pier').split('|')
  const numbers = [325, 250, 165, 110]
  const values = [80, 140, 210, 180, 144, 96]
  const series = [48, 62, 81, 69, 55, 30]
  const finish = (key: string, name: string) => page('essentials-' + key, name)

  h(c('Пешеходы и велосипедисты', 'Walkers and cyclists'), 88, 65, 1740, 96)
  chart('line', 68, 252, 1775, 738, hour, [
    [people, values, 'ink'],
    [bike, series, 'muted']
  ])
  finish('lines', c('Сравнение двух линий', 'Two-line comparison'))

  t(c('За шесть часов', 'Over six hours'), 94, 78, 1000, 34)
  h('850', 79, 234, 795, 255)
  t(
    c('пешеходов прошли\nчерез четыре точки', 'walkers passed\nfour observation sites'),
    98,
    611,
    735,
    48
  )
  chart('bar', 809, 177, 1042, 706, sites, [[people, numbers, 'ink']], true)
  finish('ranking', c('Рейтинг и сумма', 'Ranked bars and total'))

  h(c('Пик в восемь вечера', 'The 8 pm peak'), 82, 66, 1700, 104)
  chart('area', 69, 285, 1750, 700, hour, [[people, values, 'ink']], true)
  finish('area', c('График с заливкой', 'Area chart'))

  h(c('Вечерний поток', 'Evening traffic'), 89, 71, 1600, 88)
  r(96, 248, 1728, 2)
  t(people, 96, 301, 833, 38)
  t(bike, 985, 301, 835, 38)
  chart('column', 66, 393, 869, 563, hour, [[people, values, 'ink']], true)
  chart('column', 960, 393, 869, 563, hour, [[bike, series, 'muted']], true)
  finish('pair', c('Две гистограммы', 'Side-by-side columns'))

  h(c('Точки наблюдения', 'Observation sites'), 81, 64, 1747, 97)
  chart('donut', 71, 286, 1125, 680, sites, [[people, numbers, 'ink']], false, [
    'ink',
    'muted',
    'subtle',
    'accent'
  ])
  h('325', 1310, 400, 517, 155)
  t(c('пешеходов\nпрошли через парк', 'walkers crossed\nthe park'), 1320, 634, 503, 45)
  finish('distribution', c('Кольцевая диаграмма с выводом', 'Donut and insight'))

  t(c('Парк и мост', 'Park and bridge'), 92, 72, 920, 38)
  h('68%', 75, 305, 880, 245)
  t(c('всех пешеходов', 'of all walkers'), 95, 682, 836, 53)
  chart(
    'pie',
    950,
    183,
    896,
    697,
    [c('Здесь', 'Here'), c('Остальные', 'Other')],
    [[people, [575, 275], 'ink']],
    false,
    ['ink', 'subtle']
  )
  finish('share', c('Доля от целого', 'Share of total'))
  return pages
}
