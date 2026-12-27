import { preset } from '@/app/editor/slides/themes/presets'

import type { Collection } from '../designs'
import { apollo } from './apollo'
import { court } from './court'
import { cyanotype } from './cyanotype'
import { echo } from './echo'
import { forma } from './forma'
import { fuji } from './fuji'
import { gridline } from './gridline'
import { lab } from './lab'
import { ledger } from './ledger'
import { noir } from './noir'
import { rush } from './rush'
import { split } from './split'

export function editions(): Collection[] {
  const series = [
    {
      id: 'lab',
      compose: lab,
      tag: 'компьютерное зрение доклад исследование наука нейросети ml cv research data график'
    },
    {
      id: 'noir',
      compose: noir,
      tag: 'луна фотоальбом фотографии архив кино монохром чёрный черный dark photo moon'
    },
    {
      id: 'ledger',
      compose: ledger,
      tag: 'отчёт отчет квартал финансы таблица продажи диаграмма business finance report'
    },
    {
      id: 'echo',
      compose: echo,
      tag: 'музыка концерт фестиваль афиша события расписание music event poster'
    },
    {
      id: 'rush',
      compose: rush,
      tag: 'стартап продукт питч видео спорт pitch deck product launch video'
    },
    {
      id: 'court',
      compose: court,
      tag: 'спорт теннис тактика корт тренировка спортшкола sport tennis training'
    },
    {
      id: 'forma',
      compose: forma,
      tag: 'архитектура портфолио фото architecture portfolio photography'
    },
    {
      id: 'apollo',
      compose: apollo,
      tag: 'аполлон космос наука исследование доклад space research'
    },
    { id: 'fuji', compose: fuji, tag: 'фудзи гравюра выставка искусство япония art museum prints' },
    {
      id: 'gridline',
      compose: gridline,
      tag: 'растр типографика сетка плакат дизайн шрифт poster swiss typography'
    },
    {
      id: 'cyanotype',
      compose: cyanotype,
      tag: 'ботаника гербарий цианотипия архив журнал каталог botany archive editorial'
    },
    {
      id: 'split',
      compose: split,
      tag: 'спорт бег цифры метрики данные отчёт отчет тренировки аналитика sport metrics report data'
    }
  ]
  return series.map(({ id, tag, compose }) => {
    const { name } = preset(id)
    return { id, name, title: name, tag, compose, group: 'layouts', variant: 0 }
  })
}
