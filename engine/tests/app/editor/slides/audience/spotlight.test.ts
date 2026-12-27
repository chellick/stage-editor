import { expect, test } from 'bun:test'

import * as v from 'valibot'
import { effectScope } from 'vue'

import { useEngagement } from '@/app/editor/slides/audience/engagement'
import {
  engagementStatusSchema,
  engagementCommandSchema,
  type Moderation
} from '@/app/editor/slides/audience/engagement/schema'
import { navigation, type Direction } from '@/app/editor/slides/audience/navigation'

function session(clock?: () => number) {
  const scope = effectScope()
  const room = scope.run(() => useEngagement(clock))
  if (!room) throw new Error('Missing audience session')
  room.begin('local')
  const change = (edit: Moderation['edit']) =>
    room.moderate({ type: 'moderate', room: 'local', edit })
  const focus = () => room.settings.value.spotlight
  const roster = (active: number[]) =>
    room.event({ id: 'local', type: 'count', count: active.length, active })
  const accept = (guest: number, request: number) =>
    room.event({ type: 'spotlight', id: 'local', guest, request, status: 'accepted' })
  roster([1, 2, 3])
  return { room, change, focus, accept, roster, scope }
}

test('one connected guest can accept one current invitation from the local presenter', () => {
  const { room, change, focus, accept, scope } = session()
  try {
    change({ kind: 'invite', guest: 1 })
    expect(focus()).toBeNull()
    room.show(1)
    change({ kind: 'invite', guest: 7 })
    expect(focus()).toBeNull()
    change({ kind: 'block', guest: 2, block: true })
    change({ kind: 'invite', guest: 2 })
    expect(focus()).toBeNull()
    change({ kind: 'invite', guest: 1 })
    expect(focus()).toEqual({ guest: 1, request: 1, accepted: false })
    change({ kind: 'invite', guest: 3 })
    accept(3, 1)
    expect(focus()?.accepted).toBe(false)
    expect(focus()?.guest).toBe(1)
    room.event({ type: 'spotlight', id: 'local', guest: 1, request: 1, status: 'declined' })
    expect(focus()).toBeNull()
    change({ kind: 'invite', guest: 1 })
    accept(1, 1)
    expect(focus()?.accepted).toBe(false)
    accept(1, 2)
    expect(focus()).toEqual({ guest: 1, request: 2, accepted: true })
    expect(v.is(engagementStatusSchema, room.snapshot.value)).toBe(true)
    change({ kind: 'revoke', request: 1 })
    expect(focus()?.accepted).toBe(true)
    change({ kind: 'revoke', request: 2 })
    expect(focus()).toBeNull()
    accept(1, 2)
    expect(focus()).toBeNull()
  } finally {
    scope.stop()
  }
})
test('disconnect, pause, block or stop ends control without an automatic grant on reconnect', () => {
  const { room, change, focus, accept, roster, scope } = session()
  try {
    room.show(1)
    let request = 0
    function grant() {
      change({ kind: 'invite', guest: 2 })
      accept(2, ++request)
      expect(focus()?.accepted).toBe(true)
    }
    grant()
    roster([1, 3])
    roster([1, 2, 3])
    expect(focus()).toBeNull()
    grant()
    room.show(null)
    expect(focus()).toBeNull()
    change({ kind: 'invite', guest: 2 })
    room.show(1)
    expect(focus()).toBeNull()
    grant()
    change({ kind: 'block', guest: 2, block: true })
    expect(focus()).toBeNull()
    change({ kind: 'block', guest: 2, block: false })
    expect(focus()).toBeNull()
    grant()
    room.end()
    expect(focus()).toBeNull()
    room.begin('other')
    room.show(1)
    accept(2, request)
    expect(focus()).toBeNull()
  } finally {
    scope.stop()
  }
})
test('host ignores stale and racing input while allowing forward, backward and one-based jump', () => {
  const { room, change, accept, scope } = session()
  const projection = {
    played: 0,
    steps: 2,
    index: 0,
    moving: false,
    slideIds: ['one', 'two', 'three']
  }
  const advance: Direction = {
    id: 'local',
    type: 'navigate',
    guest: 1,
    request: 1,
    action: 'next',
    slide: 1,
    played: 0
  }
  const send = (other: Partial<Direction> = {}) =>
    navigation({ ...advance, ...other }, room.snapshot.value, projection)
  try {
    room.show(1)
    change({ kind: 'invite', guest: 1 })
    expect(send()).toBeNull()
    accept(1, 1)
    expect(send()).toEqual({ type: 'next' })
    expect(send({ guest: 2 })).toBeNull()
    expect(send({ request: 2 })).toBeNull()
    expect(send({ id: 'elsewhere' })).toBeNull()
    expect(send({ played: 1 })).toBeNull()
    expect(send({ slide: 2 })).toBeNull()
    expect(navigation(advance, room.snapshot.value, { ...projection, paused: true })).toBeNull()
    expect(navigation(advance, room.snapshot.value, { ...projection, moving: true })).toBeNull()
    projection.played = 1
    expect(send()).toBeNull()
    expect(send({ action: 'previous', played: 1 })).toEqual({ type: 'previous' })
    for (const target of [-1, 0, 1, 1.1, 4, Number.NaN])
      expect(send({ action: 'jump', played: 1, target })).toBeNull()
    expect(send({ action: 'jump', played: 1, target: 3 })).toEqual({ type: 'slide', index: 2 })
    projection.index = 2
    projection.played = 2
    expect(send({ slide: 3, played: 2 })).toBeNull()
    change({ kind: 'revoke', request: 1 })
    expect(send({ slide: 3, action: 'previous', played: 2 })).toBeNull()
  } finally {
    scope.stop()
  }
})
test('only invite and revoke commands cross the local presenter moderation channel', () => {
  const edit = (edit: unknown) =>
    v.is(engagementCommandSchema, { room: 'local', type: 'moderate', edit })
  expect(edit({ kind: 'invite', guest: 1 })).toBe(true)
  expect(edit({ kind: 'invite', guest: 0 })).toBe(false)
  expect(edit({ kind: 'invite', guest: 601 })).toBe(false)
  expect(edit({ kind: 'accept', guest: 1 })).toBe(false)
  expect(edit({ kind: 'revoke', request: 1 })).toBe(true)
  expect(edit({ kind: 'revoke', request: 0 })).toBe(false)
})

test('the private reply is transient and never enters a frame or the audience report', () => {
  let time = 0
  const { room, change, scope } = session(() => time)
  try {
    room.show(1)
    change({ kind: 'invite', guest: 3 })
    room.event({ type: 'spotlight', id: 'local', guest: 3, request: 1, status: 'declined' })
    expect(room.snapshot.value?.notice).toEqual({ guest: 3, kind: 'declined' })
    expect(JSON.stringify(room.settings.value)).not.toContain('declined')
    expect(JSON.stringify(room.snapshot.value?.slides)).not.toContain('declined')
    time = 5500
    room.show(2)
    expect(room.snapshot.value?.notice).toBeNull()
  } finally {
    scope.stop()
  }
})
