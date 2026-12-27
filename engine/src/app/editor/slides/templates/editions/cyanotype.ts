import type { DeckTheme } from '@/app/editor/slides/themes/presets'

import { compose } from './compose'

export function cyanotype(theme: DeckTheme) {
  const { copy: c, pages, page, title: h, text: t, photo: p, rule: r } = compose(theme)
  const artist = c('Анна Аткинс', 'Anna Atkins')
  const book = c('Британские водоросли', 'British Algae')
  const medium = c('Цианотипия', 'Cyanotype')
  const time = '1843–1853'
  const names = [
    'Porphyra laciniata',
    'Polysiphonia fastigiata',
    'Vaucheria dichotoma',
    'Bryopsis hypnoides'
  ]

  p('plant', 0, 0, 836, 1080)
  t(artist, 902, 90, 944, 39, 'ink', 'body2', 'CENTER')
  h(c('Гербарий', 'Herbarium'), 872, 362, 1000, 183, 'accent', 'CENTER')
  t(
    c('Ботаника на светочувствительной бумаге', 'Botany on light-sensitive paper'),
    898,
    638,
    948,
    33,
    'ink',
    'body3',
    'CENTER'
  )
  r(1308, 882, 132, 2, 'accent')
  t(c('XIX век', '19th century'), 1030, 923, 692, 30, 'muted', 'body3', 'CENTER')
  page('cover', c('Книжная обложка', 'Book cover'))

  t('I', 80, 84, 232, 44, 'accent')
  p('book', 354, 88, 692, 902)
  h(book.replace(' ', '\n'), 1130, 224, 748, 105)
  t(time, 1136, 604, 726, 40, 'accent')
  t(
    c(
      'Страницы альбома отпечатаны\nс настоящих образцов растений.',
      'Real specimens left their outlines\non the pages of this album.'
    ),
    1136,
    774,
    700,
    34
  )
  page('book', c('Книга и аннотация', 'Book and abstract'))

  h(medium, 74, 42, 1420, 154, 'accent')
  t('II', 1586, 94, 248, 44, 'ink', 'body2', 'RIGHT')
  const steps = [c('Образец', 'Specimen'), c('Свет', 'Exposure'), c('Отпечаток', 'Print')]
  const copy = [
    c(
      'Лист кладут на бумагу,\nчувствительную к свету.',
      'A specimen is laid out\non light-sensitive paper.'
    ),
    c('Бумагу с растением\nвыносят на солнце.', 'The paper and plant are\nexposed to sunlight.'),
    c(
      'После промывки остаётся\nсветлый силуэт на синем.',
      'After rinsing, a pale outline\nremains against blue.'
    )
  ]
  for (const [i, step] of steps.entries()) {
    const x = 82 + 594 * i
    r(x, 408, 557, 2, 'accent')
    t('0' + (i + 1), x, 448, 556, 28, 'accent')
    h(step, x, 582, 570, 78)
    t(copy[i], x, 790, 554, 36)
  }
  page('method', c('Метод в три шага', 'Three-step method'))

  p('threads', 616, 94, 686, 888)
  t(c('Таблица', 'Plate') + '   III', 76, 85, 470, 34, 'paper')
  t(names[2], 1356, 919, 530, 36, 'paper')
  page('specimen', c('Один образец', 'Single specimen'), 'accent')

  t(c('Указатель', 'Index'), 78, 58, 1030, 44)
  t(artist, 1168, 58, 676, 44, 'ink', 'body2', 'RIGHT')
  for (const [i, key] of (['veil', 'moss', 'threads', 'leaves'] as const).entries()) {
    const x = 78 + 446 * i
    p(key, x, 224, 420, 586)
    t('0' + (i + 1), x, 848, 402, 26, 'accent')
    t(names[i], x, 915, 430, 33)
  }
  page('index', c('Указатель из четырёх образцов', 'Four specimens'))

  p('veil', 0, 0, 844, 1080)
  t('01', 904, 58, 316, 35, 'accent')
  h('Porphyra\nlaciniata', 892, 196, 960, 148)
  for (const [i, pair] of [
    [c('Автор', 'Artist'), artist],
    [c('Метод', 'Process'), medium],
    [c('Период', 'Period'), time]
  ].entries()) {
    const y = 692 + i * 104
    r(904, y, 938, 2, 'muted', 0.6)
    t(pair[0], 904, y + 28, 334, 30, 'muted')
    t(pair[1], 1260, y + 23, 582, 36, 'ink', 'body2', 'RIGHT')
  }
  page('record', c('Паспорт образца', 'Specimen record'))

  h(c('Что видно\nна просвет?', 'What does\nlight reveal?'), 82, 194, 996, 135, 'paper')
  t(
    c('Сравните плотность двух силуэтов.', 'Compare the density of the two silhouettes.'),
    90,
    874,
    930,
    38,
    'paper'
  )
  p('leaves', 1094, 84, 740, 912)
  page('question', c('Вопрос с иллюстрацией', 'Illustrated question'), 'ink')

  p('moss', 142, 82, 680, 826)
  p('threads', 1098, 82, 680, 826)
  h('I', 872, 376, 176, 98, 'accent', 'CENTER')
  h('II', 872, 558, 176, 98, 'accent', 'CENTER')
  t(names[1], 142, 950, 680, 31, 'ink', 'body3', 'CENTER')
  t(names[2], 1098, 950, 680, 31, 'ink', 'body3', 'CENTER')
  page('compare', c('Сопоставление образцов', 'Paired specimens'))

  t('IV', 78, 70, 152, 42, 'accent')
  h(c('Прожилки листа', 'Leaf veins'), 304, 42, 1440, 126, 'accent')
  p('plant', 0, 266, 1920, 638)
  t('Spiraea aruncus', 82, 960, 778, 34)
  t(c('Тироль', 'Tyrol'), 1050, 960, 786, 34, 'ink', 'body3', 'RIGHT')
  page('detail', c('Увеличенный фрагмент', 'Enlarged detail'))

  h(c('Источники', 'Sources'), 70, 70, 1182, 148, 'accent')
  t('The Metropolitan Museum of Art', 82, 360, 1070, 53)
  t(artist + '   /   ' + medium, 82, 464, 970, 35, 'muted')
  r(82, 805, 1090)
  t('metmuseum.org', 82, 870, 1080, 45)
  p('book', 1246, 308, 522, 694)
  p('moss', 1506, 78, 334, 430)
  page('sources', c('Источники и ссылки', 'Image credits'))
  return pages
}
