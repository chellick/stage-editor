import type { DeckTheme } from '@/app/editor/slides/themes/presets'

import { compose } from './compose'

export function rush(theme: DeckTheme) {
  const {
    copy: c,
    pages,
    page,
    text: t,
    title: h,
    photo: p,
    rule: r,
    dot: d,
    chart
  } = compose(theme)
  const title = c('Поиск по спортивным видео', 'Sports video search')
  const clip = c('Финишный рывок', 'Final sprint')
  const labels = [c('Старт', 'Start'), c('Поворот', 'Bend'), c('Финиш', 'Finish')]
  function bar(num: string) {
    t('Rush', 79, 33, 500, 49, 'accent', 'h2')
    t(title, 528, 55, 875, 28, 'ink', 'note', 'CENTER')
    t(num + '    /    10', 1400, 55, 439, 28, 'muted', 'note', 'RIGHT')
  }
  p('bend', 0, 0, 1920, 638)
  r(0, 638, 1920, 442, 'accent')
  h('Rush', 50, 612, 980, 343, 'paper')
  t(title, 986, 789, 854, 48, 'paper', 'body', 'RIGHT')
  t(c('Демонстрация продукта', 'Product demo'), 994, 912, 840, 29, 'paper', 'note', 'RIGHT')
  page('cover', c('Продуктовая обложка', 'Product cover'))

  bar('02')
  h(c('Где начался\nрывок?', 'When did the\nsprint start?'), 61, 222, 1075, 145)
  p('stride', 1219, 177, 601, 807)
  t(
    c(
      'Тренер помнит движение,\nно не время на записи.',
      'The coach remembers the move\nbut has no timestamp.'
    ),
    77,
    762,
    950,
    44
  )
  page('problem', c('Проблема', 'Problem'))

  t('Rush     /     03', 84, 66, 550, 33, 'paper')
  h(
    c('Найти момент\nпо описанию', 'Search the footage\nwith a phrase'),
    69,
    190,
    1795,
    154,
    'paper'
  )
  r(83, 717, 1754, 167, 'paper')
  d(167, 799, 32)
  d(167, 799, 24, 'paper')
  t(clip, 257, 755, 1437, 60)
  page('idea', c('Решение', 'Solution'), 'accent')

  bar('04')
  h(c('Результаты поиска', 'Search results'), 70, 155, 1660, 110)
  const films = ['track', 'bend', 'pace'] as const
  films.forEach((v, i) => {
    const x = 78 + 592 * i
    p(v, x, 364, 569, 419)
    t(labels[i], x, 832, 343, 43, 'ink', 'h3')
    t(['00:02', '00:39', '01:05'][i], x + 340, 844, 219, 32, 'accent', 'note', 'RIGHT')
  })
  page('cards', c('Три видеопревью', 'Three video previews'))

  p('pace', 280, 74, 1360, 806)
  r(280, 918, 1360, 6, 'subtle')
  r(280, 918, 990, 6, 'paper')
  d(1270, 921, 14, 'paper')
  t('00:47     /     01:05', 281, 958, 580, 27, 'paper')
  t(c('Замедление   0,5×', 'Slow motion   0.5×'), 995, 958, 645, 27, 'paper', 'note', 'RIGHT')
  page('player', c('Видеоплеер', 'Video player'), 'ink')

  bar('06')
  h(c('Время до клипа', 'Time to clip'), 65, 140, 1763, 112)
  t(c('Тестовый пример, секунды', 'Example timings in seconds'), 78, 309, 1510, 35, 'muted')
  chart(
    'bar',
    62,
    478,
    1160,
    408,
    [c('Вручную', 'Manual'), 'Rush'],
    [[c('Секунды', 'Seconds'), [120, 15], 'accent']],
    true
  )
  h('8×', 1228, 418, 615, 246, 'accent', 'RIGHT')
  t(c('быстрее', 'faster'), 1252, 758, 587, 51, 'ink', 'body', 'RIGHT')
  page('benefit', c('Сравнение времени', 'Time comparison'))

  bar('07')
  h(c('Для кого', 'Who uses it'), 73, 195, 1700, 126)
  const roles = [c('Тренер', 'Coach'), c('Аналитик', 'Analyst'), c('Редактор', 'Editor')]
  const tasks = [
    c('Показать ошибку', 'Review a mistake'),
    c('Сравнить забеги', 'Compare races'),
    c('Собрать нарезку', 'Cut highlights')
  ]
  roles.forEach((role, i) => {
    const y = 433 + i * 165
    r(80, y, 1755, 2)
    t('0' + (i + 1), 82, y + 50, 190, 30, 'accent')
    h(role, 374, y + 28, 620, 64)
    t(tasks[i], 1085, y + 47, 713, 41)
  })
  page('users', c('Сценарии использования', 'Use cases'))

  bar('08')
  h(c('Пилот на стадионе', 'Stadium pilot'), 72, 183, 1760, 109)
  p('track', 81, 404, 1032, 578)
  t(
    c('04 недели\n03 команды\n12 забегов', '04 weeks\n03 teams\n12 races'),
    1207,
    477,
    640,
    71,
    'accent',
    'h2'
  )
  page('pilot', c('Масштаб проекта', 'Pilot scope'))

  bar('09')
  h(c('Сроки запуска', 'Launch plan'), 69, 154, 1682, 112)
  const phases = [c('Импорт', 'Import'), c('Поиск', 'Search'), c('Монтаж', 'Editing')]
  r(82, 611, 1755, 4, 'muted')
  phases.forEach((v, i) => {
    const x = 110 + 583 * i
    d(x, 613, 24)
    t('Q' + (i + 1), x - 22, 459, 365, 52, 'accent', 'h2')
    t(v, x - 22, 690, 547, 64)
  })
  page('timeline', c('Дорожная карта', 'Roadmap'))

  p('stride', 0, 0, 732, 1080)
  h(c('Запустить\nпилот', 'Start the\npilot'), 818, 225, 1034, 146, 'paper')
  t('Rush', 831, 898, 802, 76, 'paper', 'h2')
  page('end', c('Предложение', 'Call to action'), 'accent')
  return pages
}
