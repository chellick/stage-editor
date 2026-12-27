import {test,expect} from 'bun:test'
import {parsePlan,serializePlan,unverifiedFigures} from '../../engine/src/app/editor/slides/outline/parse'
test('turns headings, lists and notes into distinct editable slides',()=>{
 const plan=parsePlan('# История\n- Введение\n> Комментарий\n\n## Данные\n- Первая строка\n- **Вторая** строка\n???\nВажное замечание.\nЕщё одна строка.')
 expect(plan).toHaveLength(2)
 expect(plan[1].title).toBe('Данные')
 expect(plan[1].body).toBe('Первая строка\nВторая строка')
 expect(plan[1].notes).toBe('Важное замечание.\nЕщё одна строка.')
 expect(parsePlan(serializePlan(plan)).map(n=>n.notes)).toEqual(plan.map(n=>n.notes))
})
test('keeps plain text, Windows newlines and notes, stripping inline markup only',()=>{
 const plan=parsePlan('First\r\nHello\r\n---\r\nSecond\r\n- [Example](https://example.com)\nNotes: speak')
 expect(plan[0].body).toBe('Hello')
 expect(plan[1].body).toBe('Example')
 expect(plan[1].notes).toBe('speak')
 expect(parsePlan('A\nhello\n\nB\nworld')).toHaveLength(2)
 expect(parsePlan('  ')).toEqual([])
})
test('understands a response using speaker quotes',()=>{
 const plan=parsePlan('# Проверка\n- Обложка\n> Заметки\n\n# Выводы\n- Раз\n- Два\n> Один\n> Два')
 expect(plan.map(n=>n.title)).toEqual(['Проверка','Выводы'])
 expect(plan[1].notes).toBe('Один\nДва')
 expect(plan[0].id).not.toEqual(plan[1].id)
})

test('flags new facts and invented percentages without altering the draft',()=>{
 expect(unverifiedFigures('Из 80 проверок у «А» было 12 ошибок, у «Б» 5.','Модель Б на 37% лучше, 5 против 12.')).toEqual(['37%'])
 expect(unverifiedFigures('Сдвиг −2,4 % за 3 дня','Shift of -2.4% over 3 days')).toEqual([])
 expect(unverifiedFigures('У модели было 10 ошибок','Было 10% ошибок')).toEqual(['10%'])
})
