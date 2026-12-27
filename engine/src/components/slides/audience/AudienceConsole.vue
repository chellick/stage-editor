<script setup lang="ts">
import { uniq } from 'es-toolkit/array'
import { tv } from 'tailwind-variants'
import { computed, ref, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  glyphs,
  reactions,
  type AudienceQuestion,
  type EngagementStatus,
  type Moderation
} from '@/app/editor/slides/audience/engagement/schema'
import IconButton from '@/components/ui/button/IconButton.vue'
import theme from '@/theme/slides/engagement'

import AudienceSpotlight from './AudienceSpotlight.vue'

const { status } = defineProps<{ status: EngagementStatus }>()
const emit = defineEmits<{ send: [command: Moderation] }>()
const ui = tv(theme)()
const messages = useMessages('engagement')
const slides = useMessages('slides')
const tab = ref<'room' | 'questions' | 'summary'>(status.live ? 'questions' : 'summary')
const history = ref(false)
const pending = computed(() =>
  status.questions.filter((q) => q.state === 'pending' || q.state === 'featured')
)
const past = computed(() =>
  status.questions.filter((q) => q.state === 'answered' || q.state === 'dismissed')
)
const counts = computed(() =>
  reactions.map((kind) => ({
    kind,
    total: status.slides.reduce((n, row) => n + row.counts[kind], 0)
  }))
)
const roster = computed(() =>
  uniq([...status.active, ...status.controls.blocked]).sort((a, b) => a - b)
)
function send(edit: Moderation['edit']) {
  emit('send', { type: 'moderate', room: status.room, edit })
}
function mark(question: AudienceQuestion, state: AudienceQuestion['state']) {
  send({ kind: 'question', number: question.number, state })
}
function duration(ms: number) {
  const seconds = Math.floor(ms / 1000)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}
watch(
  () => status.live,
  (live) => {
    tab.value = live ? 'questions' : 'summary'
  }
)
</script>
<template>
  <div :class="ui.container()" data-test-id="moderator">
    <div v-if="status.live" :class="ui.tabs()">
      <button
        v-for="name in ['questions', 'room', 'summary'] as const"
        :key="name"
        type="button"
        :class="ui.tab()"
        :data-moderator="name"
        :aria-pressed="tab === name"
        @click="tab = name"
      >
        {{ messages[name] }}
        <span v-if="name === 'questions' && pending.length" :class="ui.count()">{{
          pending.length
        }}</span>
      </button>
    </div>
    <AudienceSpotlight
      v-if="status.live && status.controls.spotlight"
      :grant="status.controls.spotlight"
      @revoke="(request) => send({ kind: 'revoke', request })"
    />
    <p
      v-else-if="status.live && status.notice"
      data-test-id="spotlight-notice"
      role="status"
      :class="ui.caption()"
    >
      {{ messages.guest }} {{ status.notice.guest }} · {{ messages[status.notice.kind] }}
    </p>
    <div :class="ui.body()">
      <template v-if="tab === 'questions'">
        <label :class="ui.toggle()">
          <input
            type="checkbox"
            class="accent-[#ff5c16]"
            data-test-id="moderator-questions"
            :checked="status.controls.questions"
            @change="send({ kind: 'questions', allow: !status.controls.questions })"
          />
          {{ messages.enable }}
        </label>
        <p :class="ui.caption()">{{ messages.review }}</p>
        <div v-if="!status.questions.length" :class="ui.empty()">
          <icon-lucide-message-circle-question class="mb-1 size-6 stroke-[1.4]" />
          {{ messages.empty }}
        </div>
        <button
          v-if="past.length"
          type="button"
          :class="ui.secondary()"
          :aria-pressed="history"
          @click="history = !history"
        >
          <icon-lucide-history class="size-3.5" />{{ messages.history }} · {{ past.length }}
        </button>
        <div
          v-for="item in history && past.length ? past : pending"
          :key="item.number"
          :class="ui.card()"
          :data-status="item.state"
          :data-question="item.number"
        >
          <div class="flex items-center justify-between gap-2">
            <span :class="ui.caption()"
              >{{ messages.guest }} {{ item.guest }} ·
              {{ slides.slideNumber({ number: String(item.slide) }) }}</span
            >
            <button
              type="button"
              :class="ui.icon()"
              :aria-label="messages.block"
              @click="send({ kind: 'block', guest: item.guest, block: true })"
            >
              <icon-lucide-ban class="size-3.5" />
            </button>
          </div>
          <p dir="auto" class="mb-2 text-sm leading-snug break-words">{{ item.text }}</p>
          <div v-if="status.controls.questions" class="flex flex-wrap gap-1">
            <button
              v-if="item.state === 'dismissed' || item.state === 'answered'"
              type="button"
              :class="ui.secondary()"
              @click="
                mark(item, 'pending');
                history = false
              "
            >
              {{ messages.restore }}
            </button>
            <template v-else>
              <button
                type="button"
                :class="ui.primary()"
                :data-feature="item.number"
                @click="mark(item, item.state === 'featured' ? 'pending' : 'featured')"
              >
                {{ item.state === 'featured' ? messages.hide : messages.show }}
              </button>
              <button
                type="button"
                :class="ui.secondary()"
                :data-answered="item.number"
                @click="mark(item, 'answered')"
              >
                <icon-lucide-check class="size-3.5" />{{ messages.answered }}
              </button>
              <button
                type="button"
                :class="ui.icon()"
                :aria-label="messages.skip"
                @click="mark(item, 'dismissed')"
              >
                <icon-lucide-x class="size-3.5" />
              </button>
            </template>
          </div>
        </div>
      </template>
      <template v-if="tab === 'room'">
        <label :class="ui.toggle()">
          <input
            type="checkbox"
            class="accent-[#ff5c16]"
            data-test-id="moderator-reactions"
            :checked="status.controls.reactions"
            @change="send({ kind: 'reactions', allow: !status.controls.reactions })"
          />
          {{ messages.reactions }}
        </label>
        <p :class="ui.caption()">{{ messages.inviteHint }}</p>
        <div :class="ui.caption()">{{ messages.room }} · {{ status.active.length }}</div>
        <div v-for="guest in roster" :key="guest" :class="ui.member()">
          <span
            :class="ui.avatar()"
            :style="{ backgroundColor: 'hsl(' + ((guest * 137) % 360) + ' 54% 40%)' }"
            >{{ guest }}</span
          >
          <span class="min-w-0 flex-1">{{ messages.guest }} {{ guest }}</span>
          <button
            v-if="!status.controls.blocked.includes(guest) && !status.controls.spotlight"
            type="button"
            :class="ui.invite()"
            :data-invite="guest"
            :disabled="status.paused"
            @click="send({ kind: 'invite', guest })"
          >
            <icon-lucide-presentation class="size-3.5 shrink-0" />
            {{ messages.invite }}
          </button>
          <button
            v-if="status.controls.blocked.includes(guest)"
            type="button"
            :class="ui.secondary()"
            :data-block="guest"
            aria-pressed="true"
            @click="send({ kind: 'block', guest, block: false })"
          >
            {{ messages.unblock }}
          </button>
          <IconButton
            v-else
            :data-block="guest"
            size="sm"
            toggle
            :label="messages.block + ' · ' + messages.guest + ' ' + guest"
            @click="send({ kind: 'block', guest, block: true })"
          >
            <icon-lucide-user-round-x class="size-4" />
          </IconButton>
        </div>
      </template>
      <template v-if="tab === 'summary'">
        <div class="flex justify-between font-medium tabular-nums">
          <span>{{ messages.room }} · {{ status.visitors }}</span
          ><span>{{ messages.peak }} · {{ status.peak }}</span>
        </div>
        <div class="flex gap-1">
          <div
            v-for="count in counts"
            :key="count.kind"
            :class="ui.reaction()"
            :data-summary="count.kind"
          >
            <span class="text-lg">{{ glyphs[count.kind] }}</span>{{ count.total }}
          </div>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-center tabular-nums" data-test-id="engagement-report">
            <thead :class="ui.caption()">
              <tr>
                <th>#</th>
                <th>{{ messages.visits }}</th>
                <th>{{ messages.duration }}</th>
                <th>{{ messages.peak }}</th>
                <th>
                  <icon-lucide-chart-column class="mx-auto size-4" :aria-label="messages.actions" />
                </th>
                <th>
                  <icon-lucide-message-circle
                    class="mx-auto size-4"
                    :aria-label="messages.questions"
                  />
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in status.slides" :key="row.slide" class="border-t border-border">
                <th scope="row" class="py-2">{{ row.slide }}</th>
                <td>{{ row.visits }}</td>
                <td>{{ duration(row.milliseconds) }}</td>
                <td>{{ row.viewers }}</td>
                <td>{{ row.submissions }}</td>
                <td>{{ row.questions }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <button
          type="button"
          :class="ui.primary()"
          data-test-id="engagement-export"
          @click="send({ kind: 'export' })"
        >
          <icon-lucide-download class="size-3.5" />{{ messages.export }}
        </button>
        <p :class="ui.caption()">{{ messages.privacy }}</p>
        <p v-if="status.failed" role="alert" class="text-[#ec4545]">{{ messages.error }}</p>
      </template>
    </div>
  </div>
</template>
