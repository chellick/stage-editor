import { expect, test } from 'bun:test'

import * as v from 'valibot'
import { effectScope } from 'vue'

import { useEngagement } from '@/app/editor/slides/audience/engagement'
import { audienceReport, reportCsv } from '@/app/editor/slides/audience/engagement/report'
import {
  engagementCommandSchema,
  engagementStatusSchema,
  type Moderation
} from '@/app/editor/slides/audience/engagement/schema'

test('report counts visits, paused spans, repeat viewers, submissions and reactions on the right slide', () => {
  let t = 100
  const report = audienceReport(() => t)
  report.show(2)
  report.roster([2, 4, 8])
  t = 180
  report.show(null)
  t = 580
  report.roster([4, 8])
  report.show(2)
  report.interact('question')
  t = 600
  report.show(1)
  report.interact('clap', 2)
  report.interact('vote')
  report.roster([8, 9])
  t = 1600
  report.show(2)
  report.show(2)
  report.interact('heart')
  t = 2000
  const before = report.summary()
  expect(before.peak).toBe(3)
  expect(before.visitors).toBe(4)
  expect(reportCsv(before.slides)).toEqual(
    [
      'slide,visits,seconds,peak_viewers,poll_actions,questions,heart,clap,sparkle,laugh,wow,curious',
      '1,1,1.000,2,1,0,0,0,0,0,0,0',
      '2,2,0.500,3,0,1,1,1,0,0,0,0',
      ''
    ].join('\r\n')
  )
  t = 3000
  report.interact('laugh')
  expect(before.slides[1].counts.laugh).toBe(0)
  expect(report.summary().slides[1].milliseconds).toBe(1500)
})
test('a session hides questions until review, allows one featured message and removes blocked participants', () => {
  const scope = effectScope()
  try {
    scope.run(() => {
      const room = useEngagement(() => 0)
      const edit = (change: Moderation['edit']) =>
        room.moderate({ type: 'moderate', room: 'test', edit: change })
      const ask = (number: number, guest: number) =>
        room.event({
          type: 'question',
          id: 'test',
          guest,
          number,
          text: 'PRIVATE ' + number,
          slide: 1
        })
      room.begin('test')
      room.show(1)
      ask(1, 1)
      expect(room.snapshot.value?.questions).toEqual([])
      room.event({ type: 'count', id: 'test', count: 2, active: [1, 2] })
      edit({ kind: 'questions', allow: true })
      ask(2, 1)
      ask(3, 2)
      expect(room.feature.value).toBeNull()
      edit({ kind: 'question', number: 2, state: 'featured' })
      expect(room.feature.value).toBe('PRIVATE 2')
      room.show(null)
      expect(room.feature.value).toBeNull()
      room.show(1)
      expect(room.feature.value).toBe('PRIVATE 2')
      edit({ kind: 'question', number: 3, state: 'featured' })
      expect(room.snapshot.value?.questions.map((q) => q.state)).toEqual(['pending', 'featured'])
      edit({ kind: 'block', guest: 2, block: true })
      expect(room.feature.value).toBeNull()
      expect(room.snapshot.value?.questions.length).toBe(1)
      ask(4, 2)
      expect(room.snapshot.value?.questions.length).toBe(1)
      edit({ kind: 'questions', allow: false })
      edit({ kind: 'question', number: 2, state: 'featured' })
      expect(room.feature.value).toBeNull()
      expect(v.is(engagementStatusSchema, room.snapshot.value)).toBe(true)
      room.end()
      expect(JSON.stringify(room.snapshot.value)).not.toContain('PRIVATE')
      expect(room.snapshot.value?.slides[0].questions).toBe(2)
      room.begin('next')
      edit({ kind: 'questions', allow: true })
      expect(room.settings.value.questions).toBe(false)
      expect(room.settings.value.blocked.length).toBe(0)
    })
  } finally {
    scope.stop()
  }
})
test('reaction overlay stays bounded even if animation events are delayed, disabled or paused', () => {
  const scope = effectScope()
  try {
    scope.run(() => {
      const room = useEngagement()
      const react = () => room.event({ id: 'r', type: 'reaction', guest: 1, kind: 'wow', slide: 1 })
      room.begin('r')
      room.show(1)
      for (let i = 0; i < 123; i++) react()
      expect(room.bursts.value.length).toBe(18)
      room.show(null)
      react()
      expect(room.bursts.value).toEqual([])
      room.show(1)
      room.moderate({ type: 'moderate', room: 'r', edit: { kind: 'reactions', allow: false } })
      react()
      expect(room.bursts.value).toEqual([])
      room.end()
      expect(room.snapshot.value?.slides[0].counts.wow).toBe(123)
    })
  } finally {
    scope.stop()
  }
})
test('private speaker command validation excludes unsupported actions and out-of-range guest numbers', () => {
  const command = (edit: unknown) =>
    v.is(engagementCommandSchema, { type: 'moderate', room: 'r', edit })
  expect(command({ kind: 'feature', text: 'free text' })).toBe(false)
  expect(command({ kind: 'block', guest: -1, block: true })).toBe(false)
  expect(command({ kind: 'block', guest: 601, block: true })).toBe(false)
  expect(command({ kind: 'block', guest: 4, block: true })).toBe(true)
})
