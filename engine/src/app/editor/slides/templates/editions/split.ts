import { locale } from '@open-pencil/vue/i18n'

import { textWith, type DeckTheme } from '@/app/editor/slides/themes/presets'

import type { Design, Part } from '../designs'
import type { Photograph } from './photographs'

type Text = Extract<Part, { type: 'TEXT' }>
type Tone = 'ink' | 'accent' | 'muted' | 'subtle' | 'mist'
type Weight = 'display' | 'label'

// Elapsed times are integer tenths throughout, including the session comparisons.
const splits = [1018, 1008, 1001, 999, 988, 968]
const total = (times: number[]) => times.reduce((sum, value) => sum + value, 0)
const elapsed = total(splits)
const halfway = total(splits.slice(0, 3))
const benchmark = 6000
const target = 5850
const week = [5, 0, 8, 6, 9, 0, 4]
const repeats = [983, 981, 976, 974, 970, 966]
const two = (n: number) => String(n).padStart(2, '0')

/** A 3,000 m race report. All splits, rulers, bars and captions remain individual layers. */
export function split(theme: DeckTheme): Design[] {
  const ru = locale.get() === 'ru'
  const copy = (en: string, rus: string) => (ru ? rus : en)
  const sec = copy('s', 'с')
  const km = copy('km', 'км')
  const m = copy('m', 'м')
  const decimal = (n: number) => (n / 10).toFixed(1).replace('.', ru ? ',' : '.')
  function signed(n: number) {
    if (!n) return decimal(0)
    return (n < 0 ? '−' : '+') + decimal(Math.abs(n))
  }
  function clock(tenths: number, leading = false) {
    const t = Math.round(tenths)
    const mins = Math.floor(t / 600)
    return (
      (leading ? two(mins) : String(mins)) + ':' + two(Math.floor(t / 10) % 60) + '.' + (t % 10)
    )
  }
  const pages: Design[] = []
  let parts: Part[] = []
  function save(key: string, title: string) {
    pages.push({ id: 'split-' + key, title, paper: 'paper', parts })
    parts = []
  }

  // This scale uses the title's tight tracking for numerals and Inter's regular
  // cut for the rail labels. Paint and typography are resolved by the active theme.
  function type(
    value: string,
    x: number,
    y: number,
    width: number,
    size: number,
    color: Tone = 'ink',
    align: Text['align'] = 'LEFT',
    weight: Weight = 'display'
  ) {
    const style = weight === 'display' ? 'title' : 'body3'
    const face = textWith(theme, style)
    parts.push({
      type: 'TEXT',
      value,
      x,
      y,
      width,
      height: (size * face.line) / 100,
      style,
      scale: size / face.size,
      color,
      align
    })
  }
  function label(
    value: string,
    x: number,
    y: number,
    width: number,
    size = 28,
    color: Tone = 'muted',
    align: Text['align'] = 'LEFT'
  ) {
    type(value, x, y, width, size, color, align, 'label')
  }
  function bar(
    x: number,
    y: number,
    width: number,
    height: number,
    color: Tone = 'ink',
    opacity = 1
  ) {
    parts.push({ type: 'RECTANGLE', x, y, width, height, radius: 0, color, opacity })
  }
  function image(image: Photograph, x: number, y: number, width: number, height: number) {
    parts.push({
      type: 'RECTANGLE',
      x,
      y,
      width,
      height,
      radius: 0,
      color: 'mist',
      image
    })
  }
  function head(title: string, index: number) {
    type(title, 76, 54, 1512, 88)
    label('SPLIT   /   ' + two(index), 1604, 94, 236, 26, 'muted', 'RIGHT')
  }

  // Each leg of the finish strip represents the same distance. Contrast steps
  // towards the last leg, with the six exact times set just below the marks.
  type('SPLIT', 76, 40, 484, 88, 'accent')
  label('3 000 ' + m, 624, 78, 672, 36, 'ink', 'CENTER')
  label('10.07.2026', 1400, 78, 440, 36, 'ink', 'RIGHT')
  type(clock(elapsed, true), 32, 157, 1856, 462, 'ink', 'CENTER')
  for (const [i, t] of splits.entries()) {
    const x = 80 + i * 296
    const last = i === splits.length - 1
    bar(x, 732, 280, 84, last ? 'accent' : 'ink', last ? 1 : 0.22 + 0.18 * i)
    type(clock(t), x, 850, 280, 58, last ? 'accent' : 'ink')
  }
  label('6 × 500 ' + m, 80, 968, 700)
  label(
    copy('Track   /   Lane 01', 'Стадион   /   Дорожка 01'),
    1080,
    968,
    760,
    28,
    'muted',
    'RIGHT'
  )
  save('cover', copy('Finish strip', 'Финишные отсечки'))

  // Portrait footage can be dropped straight into the right-hand 9:16 aperture.
  label(copy('Average pace', 'Средний темп'), 80, 80, 896, 42, 'ink')
  label('02', 1088, 88, 132, 28, 'muted', 'RIGHT')
  type(clock(elapsed / 3), 64, 254, 1164, 300)
  label(copy('min per kilometre', 'мин на километр'), 80, 642, 1100, 46, 'accent')
  bar(80, 836, 1140, 2, 'muted', 0.6)
  const speed = decimal(Math.round(1080000 / elapsed))
  type(speed + ' ' + copy('km/h', 'км/ч'), 80, 882, 530, 68)
  type(
    decimal(Math.round(elapsed / 7.5)) + ' ' + sec + ' / 400 ' + m,
    636,
    882,
    584,
    68,
    'ink',
    'RIGHT'
  )
  image('stride', 1312, 28, 576, 1024)
  save('pace', copy('Average pace', 'Средний темп'))

  head(copy('Kilometre splits', 'По километрам'), 3)
  label(copy('Distance', 'Дистанция'), 80, 226, 370)
  label(copy('Split', 'Отрезок'), 480, 226, 390, 28, 'muted', 'RIGHT')
  label(copy('Elapsed', 'Время'), 926, 226, 390, 28, 'muted', 'RIGHT')
  label(copy('vs. 10:00 pace', 'К графику 10:00'), 1370, 226, 470, 28, 'muted', 'RIGHT')
  for (let i = 0; i < 3; i++) {
    const y = 302 + i * 196
    const time = total(splits.slice(0, 2 * (i + 1)))
    const delta = time - ((i + 1) * benchmark) / 3
    bar(80, y, 1760, 2, 'muted', 0.6)
    type(i + 1 + ' ' + km, 80, y + 46, 360, 88)
    type(clock(total(splits.slice(2 * i, 2 * i + 2))), 462, y + 46, 408, 88, 'ink', 'RIGHT')
    type(clock(time), 926, y + 46, 390, 88, 'ink', 'RIGHT')
    type(signed(delta) + ' ' + sec, 1370, y + 46, 470, 88, delta < 0 ? 'accent' : 'muted', 'RIGHT')
  }
  bar(80, 890, 1760, 2, 'muted', 0.6)
  label(
    copy('Target pace', 'Целевой темп') + '    ' + clock(benchmark / 3) + ' / ' + km,
    80,
    944,
    1400
  )
  save('kilometres', copy('Kilometre splits', 'Отсечки по километрам'))

  // A negative split is the second half less the first, not the gap to target.
  head(copy('Second half', 'Вторая половина'), 4)
  const second = elapsed - halfway
  type(signed(second - halfway), 48, 212, 944, 450, 'accent')
  type(sec, 1012, 480, 250, 184, 'accent')
  bar(80, 796, 1760, 2, 'muted', 0.6)
  for (const [i, t] of [halfway, second].entries()) {
    const x = 80 + 912 * i
    label(i ? '1 500 – 3 000 ' + m : '0 – 1 500 ' + m, x, 906, 352, 32)
    type(clock(t), x + 376, 850, 472, 120, 'ink', 'RIGHT')
  }
  save('halves', copy('First and second half', 'Сравнение половин'))

  head(copy('Last 500 metres', 'Последние 500 метров'), 5)
  const finalLeg = splits[5]
  const finishTimes = [elapsed - finalLeg, elapsed - 478, elapsed]
  for (const [i, t] of finishTimes.entries()) {
    const x = 80 + 592 * i
    image((['bend', 'pace', 'track'] as const)[i], x, 210, 576, 576)
    type(clock(t), x, 820, 576, 84, i === 2 ? 'accent' : 'ink')
    label(String(2500 + i * 250) + ' ' + m, x, 948, 576, 32)
  }
  save('finish', copy('Finish sequence', 'Фазы финиша'))

  // Marker position measures actual seconds gained on the April result.
  head(copy('Season progression', 'Динамика за сезон'), 6)
  const starts = [6224, 6086, 6025, elapsed]
  const dates = ['17.04', '15.05', '12.06', '10.07']
  label(copy('Date', 'Дата'), 80, 238, 240)
  label(copy('Improvement since April', 'Выигрыш с апреля'), 400, 238, 880)
  label(copy('Time', 'Время'), 1400, 238, 440, 28, 'muted', 'RIGHT')
  for (const [i, t] of starts.entries()) {
    const y = 320 + i * 164
    const gain = starts[0] - t
    const x = 400 + gain * 3.2
    const tone = i === 3 ? 'accent' : 'ink'
    label(dates[i], 80, y + 32, 232, 42, 'ink')
    if (gain > 0) bar(400, y + 58, x - 412, 2, 'muted')
    bar(x, y + 20, 10, 78, tone)
    label(decimal(gain) + ' ' + sec, x + 34, y + 32, 188, 36, tone)
    type(clock(t, true), 1420, y, 420, 96, tone, 'RIGHT')
  }
  save('season', copy('Season progression', 'Динамика за сезон'))

  trainingWeek()
  sessionComparison()
  raceDay()
  closingTime()
  return pages

  function trainingWeek() {
    // Distances share a zero baseline. Rest days have zeroes and no phantom bars.
    head(copy('Race week', 'Стартовая неделя'), 7)
    const days = ru
      ? ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
      : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    type(String(total(week)), 58, 310, 540, 352)
    type(km, 80, 754, 520, 84)
    label('06 – 12.07.2026', 80, 934, 556, 32)
    for (const [i, distance] of week.entries()) {
      const x = 720 + i * 164
      const h = distance * 62
      const tone = i === 4 ? 'accent' : 'ink'
      type(String(distance), x, 788 - h, 136, 54, tone, 'CENTER')
      if (h) bar(x, 884 - h, 136, h, tone)
      label(days[i], x, 930, 136, 32, i === 4 ? 'accent' : 'muted', 'CENTER')
    }
    bar(720, 902, 1120, 2, 'muted', 0.6)
    save('week', copy('Weekly distance', 'Километраж за неделю'))
  }

  function sessionComparison() {
    // Both sets are 500 m. A labelled 90 s baseline exposes variation in split
    // times, not absolute training volume. The race is continuous, the reps are not.
    head(copy('6 × 500 m vs. 3 000 m', '6 × 500 м и 3 000 м'), 8)
    const series = [
      { values: repeats, name: copy('Intervals', 'Повторы'), color: 'muted' },
      { values: splits, name: copy('Race', 'Забег'), color: 'accent' }
    ] as const
    for (const [row, run] of series.entries()) {
      const x = 80 + 464 * row
      bar(x, 234, 32, 8, run.color)
      label(run.name, x + 52, 218, 372, 30, 'ink')
    }
    label(
      copy('Split time in seconds', 'Время отрезка в секундах'),
      1024,
      218,
      816,
      30,
      'muted',
      'RIGHT'
    )
    for (const i of splits.keys()) {
      const x = 212 + i * 276
      for (const [j, run] of series.entries()) {
        const time = run.values[i]
        const h = (time - 900) * 3.6
        const left = x + j * 120
        bar(left, 880 - h, 108, h, run.color)
        label(decimal(time), left, 816 - h, 108, 32, run.color, 'CENTER')
      }
      label(two(i + 1), x, 928, 228, 32, 'ink', 'CENTER')
    }
    label('90 ' + sec, 80, 850, 106)
    bar(212, 892, 1608, 2, 'muted', 0.6)
    save('intervals', copy('Intervals and race', 'Повторы и забег'))
  }

  function raceDay() {
    // A continuous distance scale, with a narrow break at the end of each phase.
    head(copy('Race day', 'День старта'), 9)
    type(week[4] + ' ' + km, 68, 248, 876, 232)
    label(copy('Total distance', 'Общая дистанция'), 1020, 428, 820, 44, 'muted', 'RIGHT')
    const segments = [
      { distance: 4, name: copy('Warm-up', 'Разминка') },
      { distance: 3, name: copy('Race', 'Забег') },
      { distance: 2, name: copy('Cool-down', 'Заминка') }
    ]
    let start = 0
    for (const [i, segment] of segments.entries()) {
      const x = 80 + start * 196
      const width = 196 * segment.distance - 4
      const tone = i === 1 ? 'accent' : 'ink'
      bar(x, 606, width, 112, tone, i === 1 ? 1 : 0.66)
      label(segment.name, x, 772, width, 36, 'ink')
      type(segment.distance + ' ' + km, x, 852, width, 80, tone)
      start += segment.distance
    }
    save('race-day', copy('Race day distance', 'Дистанции в день старта'))
  }

  function closingTime() {
    // A closing time standard, with two independently editable checkpoints.
    type(copy('Next target', 'Новая цель'), 80, 74, 1152, 96)
    label('SPLIT   /   10', 1400, 122, 440, 26, 'muted', 'RIGHT')
    bar(80, 244, 1760, 2, 'muted', 0.6)
    label('3 000 ' + m, 80, 294, 380, 36, 'ink')
    label(clock(target / 3) + ' / ' + km, 560, 294, 660, 36, 'ink', 'CENTER')
    label(signed(target - elapsed) + ' ' + sec, 1280, 294, 560, 36, 'accent', 'RIGHT')
    type(clock(target, true), 42, 460, 1836, 440, 'ink', 'RIGHT')
    save('goal', copy('Next target', 'Следующая цель'))
  }
}
