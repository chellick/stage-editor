import type { DeckTheme } from '@/app/editor/slides/themes/presets'

import { compose } from './compose'

export function fuji(theme: DeckTheme) {
  const { copy: c, pages, page, title: h, text: t, photo: p, rule: r } = compose(theme)
  const artist = c('Кацусика Хокусай', 'Katsushika Hokusai')
  const mountain = c('Фудзи', 'Fuji')
  const paper = c('Бумага, цветная ксилография', 'Colour woodblock print on paper')
  const prints = [c('Волна', 'Wave'), c('Ветер', 'Wind'), c('Гора', 'Peak')]
  const view = c('Тридцать шесть видов Фудзи', 'Thirty-six Views of Mount Fuji')

  h(mountain, 64, 0, 1050, 210, 'accent')
  t(artist, 1170, 83, 670, 40, 'ink', 'body2', 'RIGHT')
  t(c('Избранные гравюры', 'Selected prints'), 1170, 149, 670, 28, 'muted', 'body3', 'RIGHT')
  p('wave', 0, 295, 1920, 785)
  page('cover', c('Афиша выставки', 'Exhibition poster'))

  t(c('СЕРИЯ', 'SERIES'), 80, 70, 600, 26, 'accent')
  h('36', 54, 132, 780, 402, 'accent')
  t(c('видов Фудзи', 'views of Mount Fuji'), 82, 692, 760, 58)
  p('bridge', 855, 78, 988, 677)
  t(
    c(
      'Гора остаётся на месте. Меняются точка\nнаблюдения, время суток и погода.',
      'The mountain stays in place. The viewpoint,\ntime of day and weather change.'
    ),
    855,
    834,
    1000,
    37
  )
  page('number', c('Число и репродукция', 'Number and print'))

  h(c('Три сюжета', 'Three motifs'), 76, 62, 1640, 114)
  r(82, 274, 1756)
  for (const [i, key] of (['wave', 'wind', 'peak'] as const).entries()) {
    const x = 82 + 592 * i
    p(key, x, 312, 572, 450)
    t('0' + (i + 1), x, 818, 86, 26, 'accent')
    h(prints[i], x + 94, 794, 472, 67)
  }
  page('contents', c('Три главы', 'Three chapters'))

  p('wave', 0, 0, 1304, 1080)
  t('01', 1380, 82, 420, 40, 'accent')
  h(prints[0], 1370, 234, 520, 112)
  t(
    c(
      'Гребень волны\nнависает над лодками.\nВ просвете видна\nгора Фудзи.',
      'The crest curls over\nthe boats. Mount Fuji\nappears in the space\nbeneath the wave.'
    ),
    1380,
    442,
    460,
    35
  )
  t('1830–32', 1380, 930, 450, 30, 'muted')
  page('close-reading', c('Разбор работы', 'Close reading'))

  h(
    c('Как изобразить\nпорыв ветра?', 'How do you draw\na gust of wind?'),
    86,
    286,
    1748,
    154,
    'paper',
    'CENTER'
  )
  t('02     /     ' + prints[1], 230, 874, 1460, 38, 'paper', 'body3', 'CENTER')
  page('question', c('Вопрос на цветном фоне', 'Question on colour'), 'accent')

  p('wind', 362, 52, 1196, 808)
  h(c('Эдзири', 'Ejiri'), 360, 904, 580, 68)
  t(paper, 950, 940, 604, 28, 'muted', 'body3', 'RIGHT')
  page('plate', c('Гравюра с музейной подписью', 'Museum plate'))

  p('boats', 80, 84, 906, 628)
  p('wind', 1050, 320, 784, 550)
  t(c('Паруса выдают направление ветра.', 'The sails reveal the wind direction.'), 80, 758, 920, 36)
  t(c('Бумага повторяет его движение.', 'Loose pages trace its path.'), 1050, 916, 800, 36)
  h(c('Движение', 'Motion'), 1048, 92, 804, 100)
  page('pair', c('Смещённый диптих', 'Offset diptych'))

  h('03', 66, 32, 656, 204, 'accent')
  h(c('Красная\nФудзи', 'Red\nFuji'), 66, 420, 780, 140)
  t(c('Южный ветер. Ясное утро.', 'South wind. Clear morning.'), 82, 940, 770, 36)
  p('peak', 888, 0, 1032, 1080)
  page('chapter', c('Начало раздела', 'Chapter opening'))

  p('peak', 0, 0, 1920, 700)
  const labels = [c('Художник', 'Artist'), c('Серия', 'Series'), c('Техника', 'Technique')]
  for (const [i, value] of [artist, view, paper].entries()) {
    const x = [80, 596, 1312][i]
    t(labels[i], x, 794, 470, 27, 'accent')
    t(value, x, 866, [480, 684, 565][i], 35)
  }
  page('catalogue', c('Каталожная запись', 'Catalogue details'))

  t(artist, 80, 74, 1140, 38)
  t('1830–32', 1350, 74, 488, 38, 'ink', 'body3', 'RIGHT')
  r(80, 164, 1758)
  p('bridge', 80, 252, 576, 404)
  h(c('Другой\nракурс', 'Another\nview'), 788, 198, 1054, 155, 'accent')
  t(view, 796, 912, 1060, 46)
  page('final', c('Финальный разворот', 'Closing spread'))
  return pages
}
