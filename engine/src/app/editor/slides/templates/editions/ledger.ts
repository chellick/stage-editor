import type { DeckTheme } from '@/app/editor/slides/themes/presets'

import { compose } from './compose'

export function ledger(theme: DeckTheme) {
  const { copy: c, pages, page, text: t, title: h, rule: r, chart, table } = compose(theme)
  const report = c('Квартальный отчёт', 'Quarterly report')
  const shop = c('Независимый книжный', 'Independent bookshop')
  const unit = c('тыс. ₽', '₽ thousand')
  const months = c('Июль|Август|Сентябрь', 'July|August|September').split('|')
  function masthead(section: string) {
    t('Ledger', 88, 40, 360, 40, 'accent', 'h2')
    t(section, 526, 56, 880, 26, 'ink', 'note', 'CENTER')
    t('Q3     /     2026', 1430, 56, 397, 26, 'ink', 'note', 'RIGHT')
    r(90, 122, 1740, 3, 'accent')
  }
  masthead(shop)
  h('Q3', 60, 110, 1170, 535, 'accent')
  t(report, 1100, 412, 729, 56)
  t(c('Июль — сентябрь 2026', 'July – September 2026'), 1104, 513, 722, 33, 'muted')
  r(90, 900, 1740, 3, 'accent')
  t(c('Учебный пример', 'Sample report'), 90, 946, 1310, 29, 'muted')
  t('01', 1580, 936, 249, 36, 'accent', 'h2', 'RIGHT')
  page('cover', c('Титул отчёта', 'Report cover'))

  masthead(report)
  h(c('Квартал в цифрах', 'Quarter at a glance'), 86, 186, 1740, 107)
  const labels = [
    c('Продано книг', 'Books sold'),
    c('Выручка, ' + unit, 'Revenue, ' + unit),
    c('Покупок', 'Transactions')
  ]
  labels.forEach((v, i) => {
    const x = 90 + 590 * i
    r(x, 466, 540)
    h(['4 800', '3 600', '3 200'][i], x, 510, 550, 137, 'accent')
    t(v, x, 717, 536, 37)
  })
  page('numbers', c('Три показателя', 'Key metrics'))

  masthead(labels[1])
  h(c('Сентябрь дал 40% выручки', 'September brought in 40% of sales'), 86, 163, 1750, 84)
  chart('column', 78, 323, 1150, 660, months, [[labels[1], [960, 1200, 1440], 'accent']], true)
  t(
    c(
      'Сентябрьская выручка\nв полтора раза выше\nиюльской.',
      'September sales were\n50% higher than\nin July.'
    ),
    1330,
    432,
    504,
    39
  )
  page('trend', c('Выручка по месяцам', 'Monthly revenue'))

  masthead(c('Категории', 'Categories'))
  h(c('Что читали', 'What sold'), 86, 190, 915, 110)
  const categories = [
    c('Проза', 'Fiction'),
    c('Детские', 'Children'),
    c('Наука', 'Science'),
    c('Другое', 'Other')
  ]
  categories.forEach((value, i) => {
    const y = 420 + i * 135
    r(90, y, 690, 2, 'muted')
    t(value, 90, y + 27, 460, 39)
    h(['2 160', '1 200', '960', '480'][i], 530, y + 9, 250, 56, 'accent', 'RIGHT')
  })
  chart(
    'donut',
    831,
    242,
    989,
    636,
    categories,
    [[labels[0], [2160, 1200, 960, 480], 'accent']],
    false,
    ['accent', 'ink', 'muted', 'subtle']
  )
  page('mix', c('Доли категорий', 'Category mix'))

  masthead(shop)
  h(c('Откуда пришли читатели', 'How readers found us'), 86, 192, 1715, 99)
  table(90, 414, 1740, 473, [
    [c('Канал', 'Channel'), ...months, c('Итого', 'Total')],
    [c('В магазине', 'Shop'), '640', '710', '850', '2 200'],
    [c('На сайте', 'Web'), '210', '310', '480', '1 000'],
    [c('Покупок', 'Total'), '850', '1 020', '1 330', '3 200']
  ])
  page('channels', c('Сводная таблица', 'Channel table'))

  h(c('1,5', '1.5'), 53, 95, 1010, 457, 'paper')
  t(c('книги в среднем\nза одну покупку', 'books per\ntransaction'), 1020, 345, 826, 82, 'paper')
  r(90, 866, 1740, 3, 'paper')
  t(
    c('4 800 книг   /   3 200 покупок', '4,800 books   /   3,200 transactions'),
    90,
    906,
    1590,
    40,
    'paper'
  )
  page('average', c('Крупная цифра', 'One big number'), 'accent')

  masthead(c('Выручка', 'Revenue'))
  h(c('Средняя цена книги', 'Average price per book'), 86, 220, 1700, 96)
  h('750 ₽', 72, 335, 1680, 284, 'accent')
  t(
    c(
      '3 600 000 ₽ выручки делим на 4 800 проданных книг.',
      'Revenue of ₽3,600,000 divided by 4,800 books sold.'
    ),
    94,
    805,
    1690,
    42
  )
  page('unit', c('Расчёт на единицу', 'Unit economics'))

  masthead(c('Прогноз', 'Forecast'))
  h('Q4', 60, 142, 760, 308, 'accent')
  t(
    c('Сколько книг заказать\nк праздникам?', 'How many books should\nwe order for the holidays?'),
    92,
    626,
    690,
    52
  )
  const scenarios = [
    c('Без роста', 'Flat sales'),
    c('Рост на 10%', '10% growth'),
    c('Рост на 20%', '20% growth')
  ]
  scenarios.forEach((s, i) => {
    const y = 282 + i * 216
    t(s, 955, y + 34, 481, 40)
    h(['4 800', '5 280', '5 760'][i], 1429, y, 395, 76, 'accent', 'RIGHT')
    r(953, y + 150, 877, 2)
  })
  page('scenarios', c('Три сценария', 'Forecast scenarios'))

  masthead(c('План', 'Plan'))
  h(c('До конца года', 'Year-end plan'), 86, 173, 1700, 116)
  const tasks = [
    c('Обновить витрину', 'Refresh the display'),
    c('Заказать тираж', 'Confirm the order'),
    c('Провести ярмарку', 'Hold a winter fair')
  ]
  tasks.forEach((s, i) => {
    const y = 416 + i * 185
    r(90, y, 1740, 2, 'muted')
    h(['10', '11', '12'][i], 88, y + 25, 270, 77, 'accent')
    t(s, 528, y + 36, 1260, 54)
  })
  page('plan', c('Календарь на квартал', 'Quarterly calendar'))

  masthead(report)
  h(c('Обсуждение', 'Discussion'), 60, 308, 1790, 176, 'accent', 'CENTER')
  t(
    c('Какой сценарий берём за основу?', 'Which forecast should guide our order?'),
    90,
    610,
    1740,
    47,
    'ink',
    'body',
    'CENTER'
  )
  r(90, 925, 1740, 3, 'accent')
  page('discussion', c('Вопрос для обсуждения', 'Discussion prompt'))
  return pages
}
