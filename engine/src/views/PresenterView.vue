<script setup lang="ts">
import { useHead } from '@unhead/vue'
import { useEventListener, useIntervalFn } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, ref, useTemplateRef, watch } from 'vue'

import { useLocale, useMessages } from '@open-pencil/vue/i18n'

import { ownsKey, shortcut } from '@/app/editor/present/keys'
import { usePresenter } from '@/app/editor/present/presenter'
import { useAppTheme } from '@/app/shell/theme'
import AudienceConsole from '@/components/slides/audience/AudienceConsole.vue'
import SpeakerNoteText from '@/components/slides/notes/SpeakerNoteText.vue'
import InkLayer from '@/components/slides/present/controls/InkLayer.vue'
import PresenterClock from '@/components/slides/present/controls/PresenterClock.vue'
import ShowBar from '@/components/slides/present/controls/ShowBar.vue'
import SlidesPanelThumbnail from '@/components/slides/SlidesPanelThumbnail.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import presenterTheme from '@/theme/slides/presenter'

/**
 * The presenter's window: the slide on show and the next one, the speaker notes, a timer, and every
 * slide to jump to, beside the deck that fills the audience's screen.
 */
const ui = tv(presenterTheme)()
const messages = useMessages('slides')
const common = useMessages('common')
function closePresenter() {
  window.close()
}
const { locale } = useLocale()
const presentationId = decodeURIComponent(location.hash.slice(1))
const { status, ended, send, board, picture, audience } = usePresenter(presentationId)

const manage = ref(new URLSearchParams(location.search).get('panel') === 'audience')
const audienceMessages = useMessages('engagement')
const controller = computed(() => audience.value?.controls.spotlight)
const pending = computed(
  () => audience.value?.questions.filter((q) => q.state === 'pending').length ?? 0
)
useHead({ title: () => messages.value.presenterView, htmlAttrs: { lang: locale } })
useAppTheme()

const current = computed(() => status.value?.slides[status.value.index] ?? null)
const next = computed(() => status.value?.slides[status.value.index + 1] ?? null)

/** Note sizes in rem, so they follow the interface's text size. */
const NOTES_SIZES = [0.875, 1, 1.125, 1.375, 1.625, 2]
const notesSize = ref(2)

const strip = useTemplateRef('strip')
const frame = computed(() =>
  picture.value?.id === current.value?.id ? picture.value?.thumbnail : current.value?.thumbnail
)
watch(
  () => status.value?.index,
  () => {
    strip.value
      ?.querySelector('[aria-current=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  },
  { flush: 'post' }
)

// Ask again until the presenting window answers: it may still be starting.
const { pause } = useIntervalFn(() => {
  if (status.value) pause()
  else send({ type: 'hello' })
}, 1000)

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (event.isComposing) return
  if (ended.value) {
    if (event.key === 'Escape' && !event.repeat) closePresenter()
    return
  }
  if (!status.value) return
  if (event.key === 'Escape') {
    if (manage.value) manage.value = false
    else if (board.value.blank) send({ type: 'blank', color: board.value.blank })
    else if (board.value.tool !== 'pointer') send({ type: 'tool', tool: 'pointer' })
    else send({ type: 'stop' })
  } else {
    if (ownsKey(event.target instanceof Element ? event.target : null, event)) return
    const action = shortcut(event, status.value.slides.length, board.value.tool)
    if (!action) return
    if (!event.repeat || ['next', 'previous'].includes(action.type)) send(action)
  }
  event.preventDefault()
})
</script>

<template>
  <div :class="ui.root()">
    <header :class="ui.header()">
      <span :class="ui.title()">{{ status?.title ?? messages.presenterView }}</span>
      <span v-if="status" :class="ui.meta()" data-test-id="presenter-counter">
        {{
          messages.presentedSlide({
            number: String(status.index + 1),
            total: String(status.slides.length)
          })
        }}
      </span>
      <span v-if="status && status.steps > 0" :class="ui.meta()">
        {{ messages.buildStep({ played: String(status.played), steps: String(status.steps) }) }}
      </span>
      <button
        v-if="audience && !ended"
        type="button"
        data-test-id="presenter-audience"
        :aria-pressed="manage"
        class="flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs hover:bg-hover aria-pressed:bg-hover"
        @click="manage = !manage"
      >
        <icon-lucide-users class="size-4" />
        <span class="hidden md:inline">{{
          audience.live ? audienceMessages.room : audienceMessages.summary
        }}</span>
        <span v-if="audience.live" class="tabular-nums">{{ audience.active.length }}</span>
        <span
          v-if="controller?.accepted"
          data-test-id="presenter-controller"
          role="status"
          class="flex items-center gap-1 border-s border-border ps-1.5 tabular-nums"
        >
          <span class="sr-only"
            >{{ audienceMessages.presenting }} · {{ audienceMessages.guest }}</span
          >
          <icon-lucide-presentation class="size-3.5 text-[#ff5c16]" />{{ controller.guest }}
        </span>
        <span v-if="pending" class="rounded-full bg-[#ff5c16] px-1.5 text-2xs text-white">{{
          pending
        }}</span>
      </button>
      <PresenterClock v-if="status && !ended" :started-at="status.startedAt" />
      <IconButton
        :label="ended ? common.close : messages.exitPresentation"
        :disabled="!status && !ended"
        @click="ended ? closePresenter() : send({ type: 'stop' })"
      >
        <icon-lucide-x class="size-3.5" />
      </IconButton>
    </header>

    <div v-if="ended" :class="ui.message()" data-test-id="presenter-ended">
      <div class="flex flex-col items-center gap-5">
        <p>{{ messages.presentationEnded }}</p>
        <button
          type="button"
          class="rounded-lg bg-panel px-4 py-2 text-sm text-surface shadow-xs hover:bg-hover"
          @click="closePresenter"
        >
          {{ common.close }} <kbd class="ms-2 text-2xs opacity-60">Esc</kbd>
        </button>
      </div>
    </div>
    <p v-else-if="!status" :class="ui.message()">{{ messages.waitingForPresentation }}</p>
    <template v-else>
      <div :class="ui.body()">
        <section :class="ui.stage()">
          <div :class="ui.current()">
            <img
              v-if="frame"
              :src="frame"
              draggable="false"
              :data-composite="!!picture"
              alt=""
              :class="ui.image()"
              data-test-id="presenter-current"
            />
            <InkLayer
              v-if="board.strokes.length || board.tool !== 'pointer'"
              :board="board"
              @draw="send"
            />
            <div
              v-if="board.blank"
              class="absolute inset-0 z-30"
              :style="{ backgroundColor: board.blank }"
              data-test-id="projector-blank"
            />
          </div>
          <div :class="ui.controls()">
            <ShowBar :board="board" @command="send" />
          </div>
        </section>
        <aside v-if="manage && audience" :class="ui.side()">
          <AudienceConsole :status="audience" @send="send" />
        </aside>
        <aside v-else :class="ui.side()">
          <span :class="ui.label()">{{ messages.nextSlide }}</span>
          <div :class="ui.next()" data-test-id="presenter-next">
            <img v-if="next?.thumbnail" :src="next.thumbnail" alt="" :class="ui.image()" />
            <span v-else-if="!next">{{ messages.endOfPresentation }}</span>
          </div>
          <div :class="ui.notesHeader()">
            <span :class="[ui.label(), 'flex-1']">{{ messages.notes }}</span>
            <IconButton
              :label="messages.smallerNotes"
              :disabled="notesSize === 0"
              @click="notesSize--"
            >
              <icon-lucide-minus class="size-3.5" />
            </IconButton>
            <IconButton
              :label="messages.largerNotes"
              :disabled="notesSize === NOTES_SIZES.length - 1"
              @click="notesSize++"
            >
              <icon-lucide-plus class="size-3.5" />
            </IconButton>
          </div>
          <div
            :key="current?.id"
            :class="ui.notes()"
            :style="{ fontSize: `${NOTES_SIZES[notesSize]}rem` }"
            data-test-id="presenter-notes"
          >
            <SpeakerNoteText
              v-if="current?.notes"
              :text="current.notes"
              :format="current.notesFormat"
            />
            <span v-else :class="ui.empty()">{{ messages.noNotes }}</span>
          </div>
        </aside>
      </div>
      <nav ref="strip" :class="ui.strip()" :aria-label="messages.slides">
        <button
          v-for="(slide, index) in status.slides"
          :key="slide.id"
          type="button"
          :class="ui.thumb({ current: index === status.index })"
          :aria-label="messages.slideNumber({ number: String(slide.number) })"
          :aria-current="index === status.index ? 'true' : undefined"
          @click="send({ type: 'slide', index })"
        >
          <SlidesPanelThumbnail
            :width="16"
            :height="9"
            :url="slide.thumbnail ?? undefined"
            class="size-full [&_img]:object-contain"
            @visible="send({ type: 'thumbnail', index, visible: $event })"
          />
          <span :class="ui.thumbNumber()">{{ slide.number }}</span>
        </button>
      </nav>
    </template>
  </div>
</template>
