import { useIntervalFn } from '@vueuse/core'
import { computed, shallowRef } from 'vue'

import { isAbortError } from '@open-pencil/std/errors'

import type { AudienceEvent } from '../types'
import { audienceReport } from './report'
import type {
  AudienceQuestion,
  AudienceSettings,
  EngagementStatus,
  Moderation,
  Reaction
} from './schema'

export type Engagement = ReturnType<typeof useEngagement>
const initial = (): AudienceSettings => ({
  spotlight: null,
  questions: false,
  reactions: true,
  blocked: [],
  feature: null
})
export function useEngagement(clock?: () => number) {
  const settings = shallowRef(initial())
  const snapshot = shallowRef<EngagementStatus | null>(null)
  const bursts = shallowRef<Array<{ number: number; kind: Reaction; guest: number }>>([])
  let saving = false
  let failed = false
  let serial = 0
  let invitation = 0
  let notice: EngagementStatus['notice'] = null
  let until = 0
  const now = clock ?? (() => performance.now())
  let live = false
  let paused = false
  let current: number | null = null
  let connected: number[] = []
  let room = ''
  let questions: AudienceQuestion[] = []
  let report = audienceReport(clock)
  const { resume, pause } = useIntervalFn(publish, 1000, { immediate: false })
  function publish() {
    if (!room) return
    snapshot.value = {
      type: 'engagement',
      room,
      live,
      failed,
      paused,
      controls: settings.value,
      notice: live && !paused && now() < until ? notice : null,
      active: connected,
      questions,
      ...report.summary()
    }
  }
  function begin(id: string) {
    room = id
    current = null
    failed = false
    report = audienceReport(clock)
    live = true
    paused = false
    notice = null
    settings.value = initial()
    connected = []
    bursts.value = []
    questions = []
    resume()
    publish()
  }
  function end() {
    if (!live) return
    pause()
    live = false
    report.show(null)
    notice = null
    settings.value = initial()
    connected = []
    bursts.value = []
    questions = []
    publish()
  }
  function show(slide: number | null) {
    if (!live || (current === slide && paused === (slide === null))) return
    current = slide
    report.show(slide)
    paused = slide === null
    if (paused) {
      bursts.value = []
      release()
    }
    publish()
  }
  async function save() {
    const target = room
    if (saving || !target) return
    saving = true
    failed = false
    const rows = report.summary().slides
    try {
      const { saveAudienceReport } = await import('./save')
      await saveAudienceReport(rows)
    } catch (error) {
      if (target === room && !isAbortError(error)) failed = true
    } finally {
      saving = false
      publish()
    }
  }
  function release() {
    if (settings.value.spotlight) settings.value = { ...settings.value, spotlight: null }
  }
  function revoke(request: number) {
    if (settings.value.spotlight?.request !== request) return
    release()
    publish()
  }
  function invite(guest: number) {
    const value = settings.value
    if (
      paused ||
      current === null ||
      value.spotlight ||
      !connected.includes(guest) ||
      value.blocked.includes(guest)
    )
      return
    notice = null
    settings.value = { ...value, spotlight: { guest, request: ++invitation, accepted: false } }
    publish()
  }
  function decision(event: Extract<AudienceEvent, { type: 'spotlight' }>) {
    const offered = settings.value.spotlight
    if (!offered || offered.request !== event.request || offered.guest !== event.guest) return
    if (event.status === 'accepted') {
      if (!connected.includes(event.guest) || paused) return
      settings.value = { ...settings.value, spotlight: { ...offered, accepted: true } }
    } else {
      release()
      const kind = event.status === 'expired' && offered.accepted ? 'ended' : event.status
      notice = { guest: offered.guest, kind }
      until = now() + 5000
    }
    publish()
  }
  function blockGuest(
    next: AudienceSettings,
    edit: Extract<Moderation['edit'], { kind: 'block' }>
  ) {
    const blocked = new Set(next.blocked)
    if (edit.block) {
      if (!connected.includes(edit.guest) && !questions.some((q) => q.guest === edit.guest))
        return false
      blocked.add(edit.guest)
      if (next.spotlight?.guest === edit.guest) next.spotlight = null
      bursts.value = bursts.value.filter((b) => b.guest !== edit.guest)
      questions = questions.filter((q) => q.guest !== edit.guest)
      if (!questions.some((q) => q.number === next.feature)) next.feature = null
    } else blocked.delete(edit.guest)
    next.blocked = [...blocked]
    return true
  }
  function moderate(command: Moderation) {
    if (room !== command.room) return
    const edit = command.edit
    if (edit.kind === 'export') {
      void save()
      return
    }
    if (!live) return
    if (edit.kind === 'invite') return invite(edit.guest)
    if (edit.kind === 'revoke') return revoke(edit.request)
    const next = { ...settings.value }
    if (edit.kind === 'block') {
      if (!blockGuest(next, edit)) return
    } else if (edit.kind === 'question') {
      if (!next.questions || !questions.some((q) => q.number === edit.number)) return
      if (edit.state === 'featured') next.feature = edit.number
      else if (next.feature === edit.number) next.feature = null
      questions = questions.map((question) =>
        question.number === edit.number ? { ...question, state: edit.state } : question
      )
    } else {
      next[edit.kind] = edit.allow
      if (!edit.allow && edit.kind === 'reactions') bursts.value = []
      if (!edit.allow && edit.kind === 'questions') next.feature = null
    }
    questions = questions.map((question) =>
      question.state === 'featured' && question.number !== next.feature
        ? { ...question, state: 'pending' }
        : question
    )
    settings.value = next
    publish()
  }
  function event(message: AudienceEvent) {
    if (message.id !== room || !live) return
    if (message.type === 'navigate') return
    if (message.type === 'spotlight') return decision(message)
    if (message.type === 'count') {
      connected = message.active
      const offered = settings.value.spotlight
      if (offered && !connected.includes(offered.guest)) release()
      report.roster(connected)
    } else {
      if (paused || message.type === 'stop') return
      if (message.type === 'vote') {
        report.interact('vote')
        return
      }
      if (settings.value.blocked.includes(message.guest)) return
      if (message.type === 'reaction') {
        if (!settings.value.reactions) return
        report.interact(message.kind, message.slide)
        bursts.value = [
          ...bursts.value.slice(-17),
          { number: ++serial, kind: message.kind, guest: message.guest }
        ]
        return
      }
      if (!settings.value.questions || questions.length >= 300) return
      const { number, guest, slide, text } = message
      report.interact('question', slide)
      questions = [...questions, { number, guest, slide, text, state: 'pending' }]
    }
    publish()
  }
  function removeBurst(number: number) {
    bursts.value = bursts.value.filter((b) => b.number !== number)
  }
  const feature = computed(() => {
    const state = snapshot.value
    if (!state?.live || state.paused || !state.controls.questions) return null
    return state.questions.find((q) => q.number === state.controls.feature)?.text ?? null
  })
  return {
    begin,
    end,
    show,
    moderate,
    revoke,
    event,
    snapshot,
    settings,
    bursts,
    feature,
    removeBurst
  }
}
