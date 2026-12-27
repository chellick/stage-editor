import type { DeckTheme } from '@/app/editor/slides/themes/presets'

import { compose } from './compose'

export function apollo(theme: DeckTheme) {
  const { copy: c, pages, page, title: h, text: t, photo: p, rule: r } = compose(theme)
  const flight = c('ПОЛЁТ', 'FLIGHT')
  const archive = c('Фотоархив', 'Photo archive')
  const launch = c('Старт', 'Launch'),
    landing = c('Посадка', 'Landing'),
    home = c('Возвращение', 'Return')
  const stages = [launch, landing, home]
  const dates = ['16', '20', '24']
  const july = c('июля', 'July')

  p('astronaut', 998, 0, 922, 1080)
  t(c('ЛУННАЯ ПРОГРАММА', 'LUNAR PROGRAM'), 78, 60, 806, 27, 'accent')
  h('Apollo', 58, 226, 920, 264)
  h('11', 66, 548, 882, 264)
  t('16 — 24   /   07   /   1969', 78, 950, 800, 37)
  page('cover', c('Титульный кадр', 'Title frame'))

  t('01    /    ' + flight, 76, 76, 610, 26, 'accent')
  h(c('Маршрут', 'Flight path'), 64, 154, 1510, 145)
  r(80, 534, 1760, 2, 'muted')
  for (const [i, name] of stages.entries()) {
    const x = 80 + i * 602
    t('0' + (i + 1), x, 446, 150, 30, 'muted')
    r(x, 528, 108, 14, 'accent')
    h(dates[i], x - 6, 576, 242, 154)
    t(july, x + 252, 674, 252, 42)
    t(name, x, 870, 548, 62)
  }
  page('flight-plan', c('Линия времени', 'Three milestones'))

  p('launch', 0, 0, 846, 1080)
  t('16.07.1969', 924, 74, 540, 32, 'accent')
  h('Saturn V', 914, 264, 958, 190)
  t(c('Космический центр Кеннеди', 'Kennedy Space Center'), 928, 548, 897, 45)
  r(928, 872, 904, 2, 'muted')
  t(c('Мыс Канаверал', 'Cape Canaveral'), 928, 906, 665, 35)
  t('39A', 1600, 898, 232, 44, 'accent', 'body', 'RIGHT')
  page('launch', c('Фото и данные', 'Image with metadata'))

  t('02    /    ' + c('ЭКИПАЖ', 'CREW'), 82, 76, 700, 30, 'paper')
  h('3', 54, 136, 706, 452, 'paper')
  t(c('человека на борту', 'crew members'), 82, 718, 685, 54, 'paper')
  for (const [i, name] of [
    c('Нил Армстронг', 'Neil Armstrong'),
    c('Майкл Коллинз', 'Michael Collins'),
    c('Базз Олдрин', 'Buzz Aldrin')
  ].entries()) {
    const y = 122 + i * 288
    r(810, y, 1024, 2, 'paper')
    h(name, 810, y + 36, 1040, 80, 'paper')
    t(
      [
        c('Командир', 'Commander'),
        c('Пилот командного модуля', 'Command module pilot'),
        c('Пилот лунного модуля', 'Lunar module pilot')
      ][i],
      810,
      y + 157,
      1024,
      38,
      'paper'
    )
  }
  page('crew', c('Состав команды', 'Team roster'), 'ink')

  p('eagle', 384, 0, 1152, 890)
  t(c('Лунный модуль', 'Lunar module'), 72, 934, 732, 40)
  t('Eagle', 804, 912, 312, 64, 'accent', 'h2', 'CENTER')
  t('LM–5', 1380, 940, 462, 30, 'muted', 'body3', 'RIGHT')
  page('specimen', c('Объект и маркировка', 'Object study'))

  h(c('На орбите', 'In orbit'), 66, 40, 1240, 126)
  t('03    /    ' + archive, 1360, 92, 478, 30, 'muted', 'body3', 'RIGHT')
  p('eagle', 76, 245, 1040, 670)
  p('orbit', 1140, 245, 698, 670)
  t(c('Перед посадкой', 'Before landing'), 76, 948, 856, 39)
  t(c('Перед стыковкой', 'Before docking'), 1140, 948, 696, 39)
  page('sequence', c('Сравнение двух фаз', 'Two phases'))

  t(c('МЕСТО ПОСАДКИ', 'LANDING SITE'), 76, 66, 1000, 30, 'accent')
  t('20.07.1969', 1328, 66, 512, 30, 'ink', 'body3', 'RIGHT')
  h(c('Море\nСпокойствия', 'Sea of\nTranquility'), 60, 280, 1830, 208)
  r(76, 902, 1764, 3, 'accent')
  t('Mare Tranquillitatis', 76, 940, 1420, 38)
  page('divider', c('Заголовок в две строки', 'Two-line section'))

  p('astronaut', 0, 0, 810, 1080)
  t('AS11–40–5903', 892, 74, 886, 32, 'accent')
  h(c('Чей это\nснимок?', 'Who took\nthis photo?'), 886, 300, 978, 146)
  t(
    c(
      'Посмотрите на отражение\nв шлеме Базза Олдрина.',
      'Look at the reflection\nin Buzz Aldrin’s visor.'
    ),
    894,
    820,
    910,
    52
  )
  page('prompt', c('Вопрос аудитории', 'Audience question'))

  for (const [i, key] of (['launch', 'eagle', 'astronaut', 'orbit'] as const).entries()) {
    p(key, 64 + i * 452, 76, 436, 698)
    t('0' + (i + 1), 64 + i * 452, 806, 330, 28, 'accent')
  }
  t(archive + '    /    Apollo 11', 64, 922, 1288, 55)
  t('NASA', 1480, 948, 374, 29, 'muted', 'body3', 'RIGHT')
  page('strip', c('Кинолента', 'Filmstrip'))

  p('rise', 828, 0, 1092, 1080)
  t('Apollo 8     /     1968', 72, 72, 686, 32, 'muted')
  h(c('Восход\nЗемли', 'Earthrise'), 68, 370, 750, 142)
  t(c('Уильям Андерс', 'William Anders') + '    /    NASA', 72, 952, 710, 34)
  page('end', c('Финальный кадр', 'End frame'))
  return pages
}
