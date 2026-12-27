import type { DeckTheme } from '@/app/editor/slides/themes/presets'

import { compose } from './compose'

export function forma(theme: DeckTheme) {
  const { copy: c, pages, page, title: h, text: t, photo: p, rule: r } = compose(theme)
  const book = c('Архитектурный атлас', 'Architecture atlas')
  const labels = [c('Рельеф', 'Relief'), c('Ритм', 'Rhythm'), c('Масштаб', 'Scale')]
  const tags = [c('Силуэт', 'Outline'), c('Повтор', 'Repetition'), c('Деталь', 'Detail')]

  p('petals', 936, 0, 984, 1080)
  h('Forma', 48, 10, 872, 268)
  r(72, 366, 786)
  t(book, 72, 394, 590, 34)
  t('01', 692, 394, 166, 34, 'ink', 'body3', 'RIGHT')
  t(c('Бетон и свет', 'Concrete and light'), 72, 950, 770, 50)
  page('cover', c('Обложка портфолио', 'Portfolio cover'))

  h(c('Фасады', 'Facades'), 64, 40, 980, 150)
  t('Forma     /     01', 1500, 78, 340, 26, 'muted', 'body3', 'RIGHT')
  for (const [i, image] of (['corner', 'fins', 'terrace'] as const).entries()) {
    const x = 72 + i * 600
    p(image, x, 302, 576, 564)
    t('0' + (i + 1), x, 908, 94, 30, 'muted')
    h(labels[i], x + 102, 898, 472, 56)
  }
  page('index', c('Содержание в трёх кадрах', 'Three-image index'))

  p('beam', 0, 0, 724, 1080)
  t('01    /    ' + labels[0], 812, 76, 860, 30, 'paper')
  h(c('Линия\nизлома', 'The edge\nof a wall'), 800, 328, 1070, 178, 'paper')
  r(812, 900, 1024, 2, 'paper')
  t(c('Как тень меняет форму стены', 'How shadows shape a wall'), 812, 930, 1024, 36, 'paper')
  page('chapter', c('Глава на тёмном фоне', 'Dark chapter opener'), 'ink')

  p('facade', 72, 74, 1200, 920)
  t('F   /   01', 1332, 72, 448, 27, 'muted')
  h(c('Фасад', 'Facade'), 1328, 152, 556, 94)
  t(
    c(
      'С улицы виден ритм\nвертикальных рёбер.\nВблизи каждое из них\nотбрасывает свою тень.',
      'Vertical fins set the pace\nfrom across the street.\nUp close, each one casts\na shadow of its own.'
    ),
    1332,
    366,
    530,
    34
  )
  r(1332, 884, 508)
  t(c('Роттердам', 'Rotterdam'), 1332, 917, 490, 30)
  page('project', c('Карточка проекта', 'Project sheet'))

  h('02', 58, 42, 676, 326)
  t(labels[1], 80, 505, 610, 68)
  p('fins', 792, 0, 558, 1080)
  p('corner', 1370, 0, 550, 1080)
  t(c('Вертикаль и диагональ', 'Vertical and diagonal'), 80, 948, 670, 34, 'muted')
  page('diptych', c('Вертикальный диптих', 'Vertical diptych'))

  p('corner', 0, 0, 1920, 836)
  h(c('Кромка', 'Edge'), 68, 875, 820, 98)
  t(
    c('Здание и небо делят кадр по диагонали.', 'The building cuts the sky on a diagonal.'),
    950,
    922,
    912,
    35
  )
  page('panorama', c('Горизонтальный кадр с подписью', 'Horizontal plate with caption'))

  t('03    /    ' + labels[2], 80, 76, 650, 32)
  h(c('От окна\nк кварталу', 'Window\nto block'), 68, 258, 900, 141)
  p('terrace', 1000, 72, 840, 640)
  p('beam', 1000, 740, 408, 268)
  p('fins', 1432, 740, 408, 268)
  t(
    c(
      'Один элемент задаёт масштаб\nвсему зданию.',
      'One element gives the entire\nbuilding its scale.'
    ),
    80,
    864,
    854,
    43
  )
  page('zoom', c('Масштаб и фрагменты', 'Scale and details'))

  p('petals', 0, 0, 1152, 1080)
  h('1:1', 1224, 8, 628, 229)
  t(c('Балконы в Кретее', 'Balconies in Créteil'), 1232, 328, 612, 46)
  for (const [i, item] of tags.entries()) {
    r(1232, 606 + i * 125, 608, 2)
    t('0' + (i + 1), 1232, 642 + i * 125, 112, 30, 'muted')
    t(item, 1390, 632 + i * 125, 450, 42)
  }
  page('details', c('Деталь и спецификация', 'Detail and specifications'))

  for (const [i, key] of (
    ['facade', 'terrace', 'corner', 'beam', 'fins', 'petals'] as const
  ).entries()) {
    const x = 72 + (i % 3) * 600,
      y = 92 + Math.floor(i / 3) * 478
    p(key, x, y, 578, 391)
    t('F — 0' + (i + 1), x, y + 402, 400, 23, 'paper')
  }
  page('contact-sheet', c('Контактный лист', 'Contact sheet'), 'ink')

  p('fins', 72, 72, 476, 544)
  t(c('Отбор и вёрстка', 'Selection and layout'), 614, 72, 648, 30, 'muted')
  t(c('Имя Фамилия', 'Your name'), 614, 136, 675, 44)
  t('studio@example.com', 1280, 72, 556, 30, 'ink', 'body3', 'RIGHT')
  r(72, 682, 1768)
  h('Forma', 52, 684, 1182, 296)
  t(book, 1280, 938, 556, 34, 'ink', 'body3', 'RIGHT')
  page('credits', c('Контакты студии', 'Studio credits'))
  return pages
}
