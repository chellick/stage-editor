<script setup lang="ts">
import { useLocalStorage } from '@vueuse/core'
import { computed, ref, shallowRef, watch } from 'vue'

import { locale, useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { installed, listPlugins } from '@/app/editor/slides/plugins/library'
import {
  languages,
  changeSpelling,
  reviewText,
  type Language,
  type Review
} from '@/app/editor/slides/spelling/review'
import { scopes, type FontScope } from '@/app/editor/slides/themes/replace-fonts'
import { stageError } from '@/app/stage/session'
import { AppDialog } from '@/components/ui/dialog'

const open = defineModel<boolean>('open', { default: true })
const store = useEditorStore()
const t = useMessages('spelling'),
  common = useMessages('common'),
  scopeNames = useMessages('replaceFonts'),
  slides = useMessages('slides')
const scope = ref<FontScope>('every')
const language = useLocalStorage<Language>('stage:spelling:language', 'auto')
const dictionary = useLocalStorage<string[]>('stage:spelling:words', [])
const choosing = ref(false)
const source = ref('')
const reviewers = computed(() => installed.value.filter((item) => item.textReview))
const reviewer = computed(() => reviewers.value.find((p) => p.id === source.value))
const available = store.state.selectedIds.size > 0
const result = shallowRef<Review>()
const pending = ref(false)
const refresh = ref(0)
const error = ref('')
const skipped = ref(new Set<string>())
const focus = ref('')
const replacement = ref('')
const field =
  'flex h-8 min-w-0 items-center gap-1.5 rounded-lg border border-border bg-panel px-2.5 text-2xs hover:bg-hover focus-visible:ring-1 focus-visible:ring-accent disabled:opacity-40'
const button = field + ' justify-center font-medium'
const names = computed(() => {
  const labels = new Intl.DisplayNames([locale.get()], { type: 'language' })
  return languages.map((key) => ({
    key,
    label: key === 'auto' ? t.value.auto : (labels.of(key.replace('_', '-')) ?? key)
  }))
})
function normalize(s: string) {
  return s.normalize('NFC').toLocaleLowerCase()
}
const filtered = computed(() => {
  const known = new Set(dictionary.value.map(normalize))
  return (
    result.value?.issues.filter(
      (row) => !skipped.value.has(row.key) && (reviewer.value || !known.has(normalize(row.word)))
    ) ?? []
  )
})
const current = computed(
  () => filtered.value.find((r) => r.key === focus.value) ?? filtered.value[0]
)
const matches = computed(() => filtered.value.filter((r) => r.word === current.value?.word))
const canReplace = computed(
  () =>
    current.value &&
    !pending.value &&
    replacement.value !== current.value.word &&
    replacement.value.trim().length > 0
)
const languageMissing = computed(() => {
  const codes = result.value?.languages
  if (!codes) return false
  return language.value === 'auto'
    ? !codes.includes('ru') || !codes.includes('en_US')
    : !codes.includes(language.value)
})
const empty = computed(() =>
  pending.value
    ? t.value.working
    : error.value
      ? error.value
      : !result.value?.layers
        ? t.value.nothing
        : languageMissing.value
          ? t.value.missing
          : t.value.correct
)
watch(current, (row) => {
  replacement.value = row?.guesses[0] ?? row?.word ?? ''
})
watch(
  [scope, source, language, refresh],
  (_, __, cleanup) => {
    const ctrl = new AbortController()
    cleanup(() => ctrl.abort())
    error.value = ''
    pending.value = true
    result.value = undefined
    focus.value = ''
    skipped.value = new Set()
    const plugin = reviewer.value
    void reviewText(store, scope.value, language.value, plugin, ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) result.value = data
      })
      .catch(() => {
        if (!ctrl.signal.aborted) error.value = plugin ? t.value.badPlugin : t.value.unavailable
      })
      .finally(() => {
        if (!ctrl.signal.aborted) pending.value = false
      })
  },
  { immediate: true }
)
void listPlugins().catch(stageError)
function apply(all: boolean) {
  const item = current.value
  if (!item || !canReplace.value) return
  if (changeSpelling(store, all ? matches.value : [item], replacement.value)) refresh.value++
  else {
    error.value = t.value.stale
    result.value = undefined
  }
}
function locate() {
  const item = current.value
  if (!item) return
  open.value = false
  store.focusSlide(item.slide)
  store.select([item.nodeId])
  store.revealNodes([item.nodeId])
  store.requestRender()
}
function learn() {
  const item = current.value
  if (!item) return
  dictionary.value = [...dictionary.value, item.word]
    .slice(-10000)
    .sort((a, b) => a.localeCompare(b))
}
function remove(word: string) {
  dictionary.value = dictionary.value.filter((w) => normalize(w) !== normalize(word))
}
</script>
<template>
  <AppDialog
    v-model:open="open"
    :heading="t.heading"
    size="xl"
    :ui="{
      content: 'w-[min(48rem,94vw)]',
      body: 'flex flex-col overflow-hidden p-0 text-2xs text-surface'
    }"
  >
    <nav class="flex shrink-0 gap-1 border-b border-border px-4 pb-3">
      <button
        v-for="name in scopes"
        :key="name"
        type="button"
        class="h-7 rounded-md px-2.5 hover:bg-hover disabled:opacity-40 aria-pressed:bg-hover aria-pressed:font-medium"
        :aria-pressed="!choosing && scope === name"
        :data-spell-scope="name"
        :disabled="name === 'selection' && !available"
        @click="
          scope = name;
          choosing = false
        "
      >
        {{ scopeNames[name] }}
      </button>
      <button
        class="ms-auto flex h-7 items-center gap-1.5 rounded-md px-2.5 hover:bg-hover aria-pressed:bg-hover"
        type="button"
        :aria-pressed="choosing"
        data-test-id="spell-dictionary"
        @click="choosing = !choosing"
      >
        <icon-lucide-book-open class="size-3.5" />{{ t.dictionary }}
        <span class="text-muted">{{ dictionary.length }}</span>
      </button>
    </nav>
    <div
      v-if="choosing"
      class="flex h-[min(25rem,54vh)] min-h-0 flex-col gap-1 overflow-y-auto p-4"
    >
      <p v-if="!dictionary.length" class="m-auto text-muted">{{ t.empty }}</p>
      <div
        v-for="word in dictionary"
        :key="word"
        class="flex items-center justify-between gap-3 border-b border-border p-2"
        :data-spelling-word="word"
      >
        <span class="truncate">{{ word }}</span
        ><button type="button" :class="button" @click="remove(word)">{{ t.include }}</button>
      </div>
    </div>
    <div
      v-else
      class="grid h-[min(25rem,54vh)] min-h-0 grid-cols-[16rem_minmax(0,1fr)]"
      data-test-id="spell-check"
      :aria-busy="pending"
    >
      <section class="flex min-h-0 flex-col border-e border-border">
        <div class="grid gap-1.5 border-b border-border p-3">
          <select
            v-if="reviewers.length"
            v-model="source"
            :class="field"
            :aria-label="t.reviewer"
            data-test-id="spell-provider"
          >
            <option value="">{{ t.system }}</option>
            <option v-for="item in reviewers" :key="item.id" :value="item.id">
              {{ item.name }}
            </option>
          </select>
          <p v-if="reviewer" class="text-muted">{{ t.pluginHint }}</p>
          <select
            v-else
            v-model="language"
            :class="field"
            :aria-label="t.language"
            data-test-id="spell-language"
          >
            <option v-for="item in names" :key="item.key" :value="item.key">
              {{ item.label }}
            </option>
          </select>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto p-1.5">
          <button
            v-for="row in filtered"
            :key="row.key"
            type="button"
            :data-spell-word="row.word"
            :aria-pressed="row === current"
            class="flex h-8 w-full items-center gap-2 rounded-md px-2 text-start hover:bg-hover aria-pressed:bg-accent/10"
            @click="focus = row.key"
          >
            <span
              class="size-1.5 shrink-0 rounded-full"
              :class="
                row.color === 'GREEN'
                  ? 'bg-green-600'
                  : row.color === 'BLUE'
                    ? 'bg-blue-500'
                    : 'bg-red-500'
              "
            />
            <span class="min-w-0 flex-1 truncate font-medium">{{ row.word }}</span>
            <span class="shrink-0 text-muted">{{ slides.slide }} {{ row.number }}</span>
          </button>
        </div>
      </section>
      <section class="flex min-h-0 flex-col gap-3 overflow-y-auto p-5">
        <p v-if="result?.partial" class="rounded-md bg-amber-500/10 p-2">{{ t.partial }}</p>
        <p
          v-if="!current"
          data-test-id="spell-empty"
          class="m-auto flex max-w-68 flex-col items-center gap-3 text-center leading-5 text-muted"
        >
          <icon-lucide-loader-circle v-if="pending" class="size-5 animate-spin" />
          <icon-lucide-check-check
            v-else-if="!error && result?.layers && !languageMissing"
            class="size-6 text-green-600"
          />
          {{ empty }}
        </p>
        <template v-else>
          <div class="flex items-center justify-between">
            <span class="font-medium">{{ slides.slide }} {{ current.number }}</span>
            <button
              type="button"
              class="flex items-center gap-1 text-muted hover:text-surface"
              @click="locate"
            >
              <icon-lucide-scan class="size-3.5" />{{ t.show }}
            </button>
          </div>
          <p
            class="min-h-16 rounded-lg bg-hover p-3 text-sm leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]"
            data-test-id="spell-context"
          >
            {{ current.start > 72 ? '…' : ''
            }}{{ current.text.slice(Math.max(0, current.start - 72), current.start)
            }}<mark
              class="rounded-sm bg-accent/15 px-0.5 font-semibold text-surface underline decoration-red-500 decoration-wavy underline-offset-4"
              >{{ current.word }}</mark
            >{{ current.text.slice(current.end, current.end + 80)
            }}{{ current.text.length > current.end + 80 ? '…' : '' }}
          </p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="suggestion in current.guesses"
              :key="suggestion"
              type="button"
              :data-suggestion="suggestion"
              :class="[button, 'max-w-full truncate aria-pressed:border-accent']"
              :aria-pressed="suggestion === replacement"
              @click="replacement = suggestion"
            >
              {{ suggestion }}
            </button>
          </div>
          <input
            v-model="replacement"
            spellcheck="false"
            :aria-label="t.manual"
            :class="field"
            data-test-id="spell-input"
            maxlength="300"
            @keydown.enter.prevent="apply(false)"
          />
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-test-id="spell-one"
              class="h-8 rounded-lg bg-accent px-3 font-medium text-white hover:brightness-95 disabled:opacity-40"
              :disabled="!canReplace"
              @click="apply(false)"
            >
              {{ t.replace }}
            </button>
            <button
              type="button"
              data-test-id="spell-all"
              :class="button"
              :disabled="!canReplace || matches.length < 2"
              @click="apply(true)"
            >
              {{ t.all }} · {{ matches.length }}
            </button>
            <button type="button" :class="[button, 'ms-auto']" @click="skipped.add(current.key)">
              {{ t.ignore }}
            </button>
          </div>
          <button
            v-if="!reviewer"
            type="button"
            class="flex items-center gap-1.5 self-start py-1 text-muted hover:text-surface"
            data-test-id="spell-learn"
            @click="learn"
          >
            <icon-lucide-book-plus class="size-3.5" />{{ t.learn }}
          </button>
        </template>
      </section>
    </div>
    <footer class="flex shrink-0 items-center gap-2 border-t border-border px-4 py-3">
      <div class="me-auto min-w-0 text-muted">
        <span v-if="result"
          >{{ t.words }} · {{ result.words }} &nbsp; {{ t.occurrences }} ·
          {{ filtered.length }}</span
        >
        <p class="mt-1 text-3xs">{{ t.skip }}</p>
      </div>
      <button
        type="button"
        :class="[button, 'shrink-0']"
        :disabled="pending"
        @click="
          choosing = false;
          refresh++
        "
      >
        {{ t.again }}
      </button>
      <button
        type="button"
        :class="[button, 'shrink-0']"
        data-test-id="spell-close"
        @click="open = false"
      >
        {{ common.close }}
      </button>
    </footer>
  </AppDialog>
</template>
