import type { DeckTheme } from '@/app/editor/slides/themes/presets'

import { compose } from './compose'

export function noir(theme: DeckTheme) {
  const { copy: c, pages, page, text: t, title: h, photo: p, rule: r, dot: d } = compose(theme)
  const book = c('Луна', 'Luna')
  const archive = c('ФОТОАРХИВ     /     NASA', 'PHOTO ARCHIVE     /     NASA')
  const series = c('Земля в кадре', 'Earth in frame')
  function note(index: string, title: string) {
    t(index, 80, 965, 300, 26, 'muted')
    t(title, 404, 957, 1120, 34, 'ink', 'body', 'CENTER')
    t('NASA', 1544, 965, 294, 26, 'muted', 'note', 'RIGHT')
  }
  p('rise', 0, 0, 1920, 1080)
  h(book, 63, 230, 860, 275)
  t(archive, 82, 62, 1320, 26)
  t(c('Серия снимков с орбиты', 'Photographs from orbit'), 84, 596, 813, 38)
  page('cover', c('Фотообложка на весь экран', 'Full-bleed photograph'))

  t(archive, 82, 62, 1320, 26)
  h(c('Между двумя\nгоризонтами', 'Between two\nhorizons'), 120, 244, 1680, 168, 'ink', 'CENTER')
  r(837, 801, 246, 2)
  t(
    c('Снимки программы «Аполлон»', 'Photographs from the Apollo program'),
    80,
    874,
    1760,
    34,
    'muted',
    'body',
    'CENTER'
  )
  page('title', c('Центрированный титул', 'Centered title'))

  p('launch', 626, 62, 668, 846)
  note('01', c('Старт', 'Liftoff'))
  page('vertical', c('Вертикальный портрет', 'Portrait plate'))

  p('eagle', 78, 70, 945, 933)
  t('02', 1125, 107, 582, 34, 'muted')
  h(c('Модуль', 'The module'), 1113, 348, 753, 116)
  t(
    c(
      'На чёрном фоне виден\nкаждый изгиб фольги.',
      'Every fold in the foil catches\nthe light against the black sky.'
    ),
    1124,
    567,
    682,
    42
  )
  page('detail', c('Снимок с описанием', 'Annotated plate'))

  t('03', 82, 62, 600, 26, 'paper')
  h(c('Поверхность', 'Surface'), 74, 294, 1754, 204, 'paper', 'CENTER')
  t(
    c('Пыль, камень и следы', 'Dust, rock and footprints'),
    90,
    684,
    1740,
    41,
    'paper',
    'body',
    'CENTER'
  )
  page('section', c('Белый разделитель', 'White divider'), 'ink')

  p('astronaut', 0, 0, 1152, 1080)
  h(c('Визор', 'Visor'), 1214, 83, 660, 134)
  t(
    c(
      'В отражении можно\nразглядеть фотографа.',
      'Look closely to see\nthe photographer in\nthe reflection.'
    ),
    1230,
    416,
    632,
    39
  )
  t('04     /     NASA', 1230, 955, 612, 27, 'muted')
  page('portrait', c('Фото с выносной подписью', 'Portrait with side caption'))

  p('orbit', 85, 87, 853, 805)
  p('rise', 978, 87, 853, 805)
  note('05', series)
  page('diptych', c('Диптих', 'Diptych'))

  const gallery = ['launch', 'eagle', 'astronaut', 'orbit', 'rise'] as const
  gallery.forEach((v, i) => {
    const x = 60 + 363 * i
    p(v, x, 247, 343, 462)
    t('0' + (i + 1), x, 749, 239, 25, 'muted')
  })
  t(archive, 60, 58, 1500, 26)
  page('strip', c('Контактный лист', 'Contact sheet'))

  d(965, 314, 162, 'ink')
  d(1019, 286, 154, 'paper')
  h(c('После заката', 'After sunset'), 80, 595, 1760, 146, 'ink', 'CENTER')
  t(c('Фотография и свет', 'Photography and light'), 80, 836, 1760, 35, 'muted', 'body', 'CENTER')
  page('moon', c('Заставка с графикой', 'Graphic interlude'))

  h(book, 72, 64, 1460, 184)
  r(81, 386, 1755, 2)
  t(c('Снимки', 'Images'), 83, 441, 608, 42, 'muted')
  t('NASA', 950, 433, 808, 55)
  t(c('Серия', 'Series'), 83, 626, 608, 42, 'muted')
  t(series, 950, 620, 809, 52)
  r(81, 934, 1755, 2)
  page('credits', c('Источники', 'Image credits'))
  return pages
}
