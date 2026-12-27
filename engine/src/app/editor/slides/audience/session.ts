import { useIntervalFn, watchDebounced } from '@vueuse/core'
import { computed, onDeactivated, onScopeDispose, ref, shallowRef, watch } from 'vue'

import { slideBuild } from '@open-pencil/scene-graph/slides'

import type { EditorStore } from '@/app/editor/active-store'
import type { Board } from '@/app/editor/present/ink'
import type { StageHost } from '@/app/stage/host'

import type { Engagement } from './engagement'
import { navigation, type Navigation } from './navigation'
import { audiencePolls } from './polls'
import { makeSnapshotRenderer, snapshot } from './snapshot'
import type { AudienceFrame, AudienceProgress, AudienceNetwork, AudienceSession } from './types'

// Keep the invitation alive while a slide stays on screen. The host stops after 45 seconds without a pulse.
const HEARTBEAT_MS = 10000
export function useAudience(
  store: EditorStore,
  host: StageHost,
  board: () => Board,
  engagement: Engagement,
  navigate: (action: Navigation) => void
) {
  const networks = shallowRef<AudienceNetwork[]>([])
  const selected = ref('')
  const session = shallowRef<AudienceSession | null>(null)
  const viewers = ref(0)
  const paused = ref(false)
  const suspended = computed(() => paused.value || !!board().blank)
  const revision = ref(0)
  watchDebounced(
    () => (session.value && !suspended.value ? board().strokes : null),
    (marks) => {
      if (marks) revision.value++
    },
    { debounce: 150 }
  )
  const failed = ref(false)
  const busy = ref(false)
  const projector = audiencePolls(store)
  let version = 0
  const pulse = useIntervalFn(
    () => {
      const active = session.value
      if (active) void host.audiencePulse(active.id).catch(() => error(active.id))
    },
    HEARTBEAT_MS,
    { immediate: false }
  )
  let renderer: Awaited<ReturnType<typeof makeSnapshotRenderer>> | undefined
  let lastImage = ''
  let lastFrame: Extract<AudienceFrame, { paused: false }> | undefined
  const status = computed(() => store.state.presentation)

  function clear() {
    version++
    engagement.end()
    pulse.pause()
    renderer?.destroy()
    renderer = undefined
    lastImage = ''
    lastFrame = undefined
    session.value = null
    viewers.value = 0
    busy.value = false
    paused.value = false
  }

  function stop() {
    const active = session.value
    clear()
    if (active)
      void host.audienceStop(active.id).catch(() => {
        failed.value = true
      })
  }

  function error(id: string) {
    if (session.value?.id !== id) return
    failed.value = true
    stop()
  }

  async function refresh() {
    try {
      const entries = await host.audienceNetworks()
      networks.value = entries
      if (!entries.some((network) => network.address === selected.value))
        selected.value = entries[0]?.address ?? ''
    } catch {
      failed.value = true
    }
  }

  async function start() {
    if (!selected.value || session.value || busy.value) return
    busy.value = true
    failed.value = false
    const current = ++version
    try {
      const prepared = await makeSnapshotRenderer()
      if (version !== current || !status.value) {
        prepared.destroy()
        return
      }
      renderer = prepared
      const active = await host.audienceStart(selected.value)
      if (version !== current || !status.value) {
        await host.audienceStop(active.id)
        return
      }
      engagement.begin(active.id)
      session.value = active
      pulse.resume()
    } catch {
      if (current === version) {
        failed.value = true
        stop()
      }
    } finally {
      if (current === version) busy.value = false
    }
  }

  const automatic = computed(() => {
    const first = status.value?.slideIds[0]
    return !!first && slideBuild(store.graph, first)[0]?.onClick === false
  })
  const held = computed(() => !!status.value?.paused || board().paused)
  function changing(active: AudienceSession, controls: AudienceFrame['controls']) {
    // A revoke or block during a transition must take effect immediately,
    // without sharing the moving slide or its unpainted build.
    if (!lastFrame?.progress) return
    const progress: AudienceProgress = { ...lastFrame.progress, ready: false }
    void host
      .audienceFrame(active.id, { ...lastFrame, controls, progress })
      .catch(() => error(active.id))
  }

  // A tally update only sends counts. A changed slide or build gets a fresh,
  // presentation-only JPEG. Preserve the last settled view during transitions.
  const current = computed(() => {
    const show = status.value
    if (!session.value || !show || suspended.value || show.moving) return null
    const slide = store.graph.getNode(show.slideIds[show.index])
    if (!slide) return null
    return {
      key: slide.id + '/' + show.played + '/' + revision.value,
      slide,
      frame: {
        paused: false as const,
        slide: show.index + 1,
        total: show.slideIds.length,
        progress: {
          played: show.played,
          steps: show.steps,
          automatic: show.index === 0 && automatic.value,
          ready: !held.value
        },
        polls: projector.collect(slide)
      }
    }
  })
  watch(
    [session, suspended, current, engagement.settings],
    ([active, hold, prepared, controls]) => {
      if (!active || !renderer) return
      if (hold) {
        lastImage = ''
        lastFrame = undefined
        engagement.show(null)
        void host.audienceFrame(active.id, { paused: true, controls }).catch(() => error(active.id))
        return
      }
      if (!prepared) return changing(active, controls)
      try {
        const image =
          lastImage === prepared.key
            ? undefined
            : snapshot(
                renderer,
                store,
                prepared.slide,
                board().id === prepared.slide.id ? board().strokes : undefined
              )
        lastImage = prepared.key
        lastFrame = prepared.frame
        engagement.show(prepared.frame.slide)
        void host
          .audienceFrame(active.id, { ...prepared.frame, controls }, image)
          .catch(() => error(active.id))
      } catch {
        error(active.id)
      }
    }
  )
  const off = host.onAudience((event) => {
    if (event.id !== session.value?.id) return
    if (event.type === 'navigate') {
      if (suspended.value || held.value) return
      const next = navigation(event, engagement.snapshot.value, status.value)
      if (next) navigate(next)
      return
    }
    if (event.type === 'vote' && (suspended.value || !projector.answer(event))) return
    engagement.event(event)
    if (event.type === 'count') viewers.value = event.count
    if (event.type === 'stop') {
      failed.value = true
      clear()
    }
  })
  watch(
    () => status.value?.id,
    () => stop()
  )
  onDeactivated(stop)
  onScopeDispose(() => {
    stop()
    off()
  })
  return { networks, selected, session, viewers, paused, busy, failed, start, stop, refresh }
}
