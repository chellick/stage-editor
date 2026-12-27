<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, onScopeDispose, ref, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import type { Board } from '@/app/editor/present/ink'
import { openPresenterWindow } from '@/app/editor/present/window'
import type { Engagement } from '@/app/editor/slides/audience/engagement'
import { requestedAudienceOptions } from '@/app/editor/slides/audience/launch'
import type { Navigation } from '@/app/editor/slides/audience/navigation'
import { useAudience } from '@/app/editor/slides/audience/session'
import type { StageHost } from '@/app/stage/host'
import theme from '@/theme/slides/audience'

import AudienceProjection from './AudienceProjection.vue'
import AudienceSpotlight from './AudienceSpotlight.vue'
const { host, board, engagement } = defineProps<{
  host: StageHost
  board: Board
  engagement: Engagement
}>()
const emit = defineEmits<{ navigate: [action: Navigation] }>()
const grant = computed(() => engagement.settings.value.spotlight)
const HIDE_CONTROLS_MS = 3000
const COPIED_NOTICE_MS = 1800
const store = useEditorStore()
const labels = useMessages('audience')
const spectators = useMessages('engagement')
const slides = useMessages('slides')
function manage() {
  const show = store.state.presentation
  if (!show) return
  open.value = false
  openPresenterWindow(show.id, slides.value.presenterView, 'audience')
}
const ui = tv(theme)()
const open = ref(requestedAudienceOptions(store))
const { networks, selected, session, viewers, paused, busy, failed, start, stop, refresh } =
  useAudience(
    store,
    host,
    () => board,
    engagement,
    (action) => emit('navigate', action)
  )
const qr = ref('')
const copied = ref(false)
const copyError = ref(false)
const hidden = ref(false)
let copyTimer: ReturnType<typeof setTimeout> | undefined
let idleTimer: ReturnType<typeof setTimeout> | undefined
function wake() {
  hidden.value = false
  clearTimeout(idleTimer)
  idleTimer = setTimeout(() => {
    hidden.value = true
  }, HIDE_CONTROLS_MS)
}
wake()
useEventListener(window, 'pointermove', wake)
watch(
  open,
  (visible) => {
    wake()
    if (visible && !session.value) void refresh()
  },
  { immediate: true }
)
watch(session, async (active) => {
  qr.value = ''
  copied.value = false
  copyError.value = false
  if (!active) return
  try {
    const { toDataURL } = await import('qrcode')
    const result = await toDataURL(active.url, { width: 440, margin: 4, errorCorrectionLevel: 'M' })
    if (session.value === active) qr.value = result
  } catch {
    qr.value = ''
  }
})
watch(failed, (value) => {
  if (value) open.value = true
})
async function copy() {
  if (!session.value) return
  try {
    await navigator.clipboard.writeText(session.value.url)
    copied.value = true
    copyError.value = false
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      copied.value = false
    }, COPIED_NOTICE_MS)
  } catch {
    copyError.value = true
  }
}
onScopeDispose(() => {
  clearTimeout(copyTimer)
  clearTimeout(idleTimer)
})
</script>
<template>
  <AudienceProjection v-if="session && !board.blank && !paused" :engagement="engagement" />
  <div
    v-show="!board.blank"
    data-slot="audience-control"
    :class="ui.root()"
    @pointerdown.stop
    @click.stop
  >
    <button
      type="button"
      data-test-id="audience-toggle"
      :aria-expanded="open"
      :aria-label="labels.title"
      :class="ui.toggle()"
      :data-hidden="hidden && !open && !session"
      @click="open = !open"
    >
      <span
        v-if="session"
        class="size-2 rounded-full"
        :class="paused ? 'bg-[#ffd266]' : 'bg-[#4ad289]'"
      />
      <icon-lucide-radio v-else class="size-4" />
      <template v-if="session"
        ><icon-lucide-users class="size-4" /><span
          data-test-id="audience-count"
          class="tabular-nums"
          >{{ viewers }}</span
        ></template
      >
      <span v-else-if="!open">{{ labels.title }}</span>
      <span
        v-if="grant?.accepted"
        class="flex items-center gap-1 border-s border-white/30 ps-2 tabular-nums"
        data-test-id="audience-controller"
        role="status"
      >
        <span class="sr-only">{{ spectators.presenting }} · {{ spectators.guest }}</span>
        <icon-lucide-presentation class="size-4 text-[#ff9060]" />{{ grant.guest }}
      </span>
      <icon-lucide-chevron-up v-if="open" class="size-3" />
      <icon-lucide-chevron-down v-else class="size-3" />
    </button>
    <section
      v-if="open"
      data-test-id="audience-panel"
      :class="ui.panel()"
      :aria-label="labels.title"
    >
      <header class="flex items-center justify-between">
        <h2 class="text-sm font-semibold">{{ labels.title }}</h2>
        <button type="button" :class="ui.icon()" :aria-label="labels.close" @click="open = false">
          <icon-lucide-x class="size-4" />
        </button>
      </header>
      <template v-if="session">
        <AudienceSpotlight v-if="grant" :grant="grant" @revoke="engagement.revoke" />
        <div class="space-y-1 text-center">
          <h3 class="font-semibold">{{ labels.join }}</h3>
          <p :class="ui.help()">{{ labels.viewers }} · {{ viewers }}</p>
        </div>
        <img v-if="qr" :src="qr" :alt="labels.join" :class="ui.qr()" data-test-id="audience-qr" />
        <div class="flex items-center gap-1 rounded-lg bg-hover p-2">
          <span
            dir="ltr"
            data-test-id="audience-url"
            class="min-w-0 flex-1 select-all text-2xs leading-relaxed break-all"
            >{{ session.url }}</span
          >
          <button
            type="button"
            :class="ui.icon()"
            :aria-label="copied ? labels.copied : labels.link"
            @click="copy"
          >
            <icon-lucide-check v-if="copied" class="size-4 text-[#26bb76]" />
            <icon-lucide-copy v-else class="size-4" />
          </button>
        </div>
        <p v-if="copyError" :class="ui.error()">{{ labels.copyFailed }}</p>
        <button type="button" :class="ui.action()" data-test-id="audience-manage" @click="manage">
          <icon-lucide-users class="size-4" />{{ spectators.manage }}
          <icon-lucide-external-link class="size-3.5" />
        </button>
        <div class="flex items-stretch gap-2">
          <button
            type="button"
            :class="ui.action()"
            data-test-id="audience-pause"
            :aria-pressed="paused"
            @click="paused = !paused"
          >
            <icon-lucide-play v-if="paused" class="size-3.5 shrink-0" />
            <icon-lucide-pause v-else class="size-3.5 shrink-0" />
            {{ paused ? labels.resume : labels.pause }}
          </button>
          <button type="button" :class="ui.action()" data-test-id="audience-stop" @click="stop">
            <icon-lucide-square class="size-3 shrink-0 fill-[#e75555] text-[#e75555]" />{{
              labels.stop
            }}
          </button>
        </div>
      </template>
      <template v-else>
        <p>{{ labels.hint }}</p>
        <label class="flex flex-col gap-1.5">
          <span class="font-medium">{{ labels.network }}</span>
          <span class="flex items-center gap-2">
            <select
              v-if="networks.length"
              v-model="selected"
              class="h-8 min-w-0 flex-1 rounded-lg border border-border bg-panel px-2 text-xs"
              :disabled="busy"
            >
              <option v-for="network in networks" :key="network.address" :value="network.address">
                {{ network.name }} · {{ network.address }}
              </option>
            </select>
            <span v-else :class="ui.help()">{{ labels.offline }}</span>
            <button
              type="button"
              :class="ui.icon()"
              :aria-label="labels.refresh"
              :disabled="busy"
              @click="refresh"
            >
              <icon-lucide-refresh-cw class="size-3.5" />
            </button>
          </span>
        </label>
        <p :class="ui.help()">{{ labels.limits }}</p>
        <p
          data-test-id="audience-privacy"
          class="rounded-lg bg-[#eab357]/15 p-2.5 text-2xs leading-relaxed"
        >
          {{ labels.privacy }}
        </p>
        <p v-if="failed" role="alert" :class="ui.error()">{{ labels.failed }}</p>
        <button
          type="button"
          data-test-id="audience-start"
          :class="ui.share()"
          :disabled="!selected || busy"
          @click="start"
        >
          <icon-lucide-loader-circle v-if="busy" class="size-4 motion-safe:animate-spin" />
          <icon-lucide-radio v-else class="size-4" />{{ labels.start }}
        </button>
      </template>
    </section>
  </div>
</template>
