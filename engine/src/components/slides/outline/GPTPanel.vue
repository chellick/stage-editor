<script setup lang="ts">
import { useClipboard } from '@vueuse/core'
import { computed, nextTick, onScopeDispose, ref, useTemplateRef, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import { mediaSlide } from '@/app/editor/slides/media/actions'
import { insertPlan, textTooLong } from '@/app/editor/slides/outline/content'
import { planDesign } from '@/app/editor/slides/outline/design'
import { readSource } from '@/app/editor/slides/outline/files'
import {
  applySuggestions,
  documentContext,
  type GPTScope,
  type Suggestion
} from '@/app/editor/slides/outline/gpt'
import { card, type PlanSlide } from '@/app/editor/slides/outline/parse'
import { slideTheme } from '@/app/editor/slides/themes'
import { palette, preset, themeLabel, themes } from '@/app/editor/slides/themes/presets'
import { useStageCodex } from '@/app/stage/codex'
import { stageHost as host } from '@/app/stage/host'
import SlidePreview from '@/components/slides/templates/SlidePreview.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'

const { visible } = defineProps<{ visible: boolean }>()
const emit = defineEmits<{ close: [] }>()
const store = useEditorStore()
const t = useMessages('slideGPT')
const common = useMessages('common')
const outline = useMessages('outline')
const names = useMessages('slideTheme')
const { copy, copied } = useClipboard()
const codex = useMessages('codexModel')
const { status, refresh: check, models, selected, setModel } = useStageCodex()
const scope = ref<GPTScope>(
  store.getSelectedNodes().some((n) => n.type !== 'SLIDE') ? 'selection' : 'slide'
)
const scopes: GPTScope[] = ['selection', 'slide', 'deck', 'none']
const includeNotes = ref(false)
const source = ref('')
const filename = ref('')
const loading = ref(false)
const pending = ref('')
const busy = computed(() => !!pending.value || loading.value)
const prompt = ref('')
const error = ref('')
const input = useTemplateRef<HTMLTextAreaElement>('input')
const picker = useTemplateRef<HTMLInputElement>('picker')
const feed = useTemplateRef<HTMLElement>('feed')
const initialTheme = slideTheme(store.graph, mediaSlide(store))
const family = ref(initialTheme.id === 'local' ? 'white' : initialTheme.id)
const options = themes.some((item) => item.id === family.value) ? themes : [initialTheme, ...themes]
const theme = computed(() => options.find((item) => item.id === family.value) ?? preset('white'))
const context = useSceneComputed(() =>
  documentContext(store, visible ? scope.value : 'none', includeNotes.value)
)
const noSelection = computed(
  () => scope.value === 'selection' && context.value.targets.length === 0
)
const canSend = computed(
  () =>
    status.value === 'ready' &&
    !busy.value &&
    !!prompt.value.trim() &&
    !noSelection.value &&
    !context.value.overflow &&
    source.value.length <= 24000
)
type Turn = {
  question: string
  message: string
  edits: Suggestion[]
  slides: PlanSlide[]
  done?: 'applied' | 'inserted' | 'dismissed'
}
const turns = ref<Turn[]>([])
const history = computed(() =>
  turns.value.slice(-6).map((turn) => {
    const answer = [
      turn.message,
      ...turn.edits
        .filter((item) => item.checked)
        .map((item) => t.value.slideLabel + ' ' + item.field.slide + ' · ' + item.text),
      ...turn.slides.map((s) => [s.title, s.body, s.notes].filter(Boolean).join('\n')),
      turn.done ? t.value[turn.done] : ''
    ]
      .filter(Boolean)
      .join('\n')
    return { question: turn.question, answer: answer.slice(0, 16000) }
  })
)
const showContext = ref(false)
const actions = {
  shorten: 'shortenAction',
  review: 'reviewAction',
  script: 'scriptAction',
  create: 'createAction'
} as const
const chip =
  'flex min-h-8 items-center gap-2 rounded-md border border-border px-2.5 py-1 text-start text-2xs leading-4 hover:bg-hover'
const control =
  'h-7 min-w-0 cursor-pointer rounded-md bg-hover px-1.5 text-2xs leading-5 text-surface'
const edit =
  'w-full resize-y rounded-md border border-border bg-panel px-2 py-1.5 text-xs leading-4 outline-none focus:border-accent'
const primary =
  'rounded-md bg-[#ff5c16] px-3 py-1.5 text-2xs font-medium text-white hover:bg-[#e65310] disabled:opacity-40'
watch(
  () => visible,
  (open) => {
    if (!open) return
    void check()
    void nextTick(() => input.value?.focus())
  },
  { immediate: true }
)
function stop() {
  const id = pending.value
  pending.value = ''
  if (id) void host?.gptStop(id)
}
onScopeDispose(stop)
function reset() {
  if (busy.value) return
  turns.value = []
  showContext.value = false
  source.value = filename.value = prompt.value = error.value = ''
  includeNotes.value = false
  input.value?.focus()
}
function suggestion(kind: 'shorten' | 'review' | 'script' | 'create') {
  prompt.value = kind === 'create' ? t.value.createPrompt + ' ' : t.value[kind]
  if (kind === 'script') {
    includeNotes.value = true
    scope.value = 'slide'
  }
  if (kind === 'create') scope.value = 'none'
  input.value?.focus()
}
async function attach() {
  const file = picker.value?.files?.[0]
  if (!file || !picker.value) return
  picker.value.value = ''
  loading.value = true
  error.value = ''
  try {
    const content = await readSource(file)
    if (content.length > 24000) {
      error.value = outline.value.length
      return
    }
    source.value = content
    filename.value = file.name
  } catch {
    error.value = outline.value.fileError
  } finally {
    loading.value = false
  }
}
function end() {
  void nextTick(() => {
    if (feed.value) feed.value.scrollTop = feed.value.scrollHeight
  })
}
async function send() {
  if (!host || !canSend.value) return
  const id = crypto.randomUUID()
  const question = prompt.value.trim()
  const { targets } = context.value
  pending.value = id
  error.value = ''
  end()
  try {
    const result = await host.gptSend({
      id,
      model: selected.value,
      prompt: question,
      fields: targets.map((target) => ({ ...target.field })),
      source: source.value,
      history: history.value
    })
    if (id !== pending.value) return
    if ('error' in result) {
      if (result.error === 'login' || result.error === 'missing') status.value = result.error
      error.value = t.value[result.error]
      return
    }
    const edits: Suggestion[] = []
    for (const change of result.changes) {
      const target = targets.find((member) => member.field.id === change.id)
      if (!target?.field.editable) {
        error.value = t.value.invalid
        return
      }
      if (target.field.value !== change.text)
        edits.push({ ...target, text: change.text, checked: true })
    }
    const slides = result.slides.map((item) => card(item.title, item.body, item.notes, item.layout))
    turns.value.push({ question, message: result.message, edits, slides })
    prompt.value = source.value = filename.value = ''
    await nextTick()
    feed.value?.querySelector('[data-gpt-turn]:last-of-type')?.scrollIntoView({ block: 'start' })
  } catch {
    if (pending.value === id) error.value = t.value.connection
  } finally {
    if (pending.value === id) pending.value = ''
  }
}
function apply(turn: Turn) {
  if (busy.value || turn.done) return
  error.value = ''
  if (!applySuggestions(store, turn.edits, t.value.apply)) {
    error.value = t.value.updated
    return
  }
  turn.done = 'applied'
}
async function insert(turn: Turn) {
  if (busy.value || turn.done) return
  loading.value = true
  error.value = ''
  try {
    if (!(await insertPlan(store, turn.slides, theme.value))) {
      error.value = outline.value.stale
      return
    }
    turn.done = 'inserted'
  } catch {
    error.value = outline.value.stale
  } finally {
    loading.value = false
  }
}
</script>
<template>
  <section
    class="flex h-full min-h-0 flex-col text-xs text-surface"
    data-test-id="gpt-panel"
    @keydown.esc.stop="emit('close')"
  >
    <div class="flex h-10 shrink-0 items-center gap-1 border-b border-border px-2">
      <div
        class="me-auto min-w-0 flex-1"
        :data-test-id="status === 'ready' ? 'gpt-ready' : undefined"
      >
        <select
          v-if="status === 'ready'"
          data-test-id="codex-chat-model"
          :value="selected"
          class="h-7 min-w-0 max-w-[75%] cursor-pointer rounded-md bg-transparent px-1 text-xs font-medium text-surface hover:bg-hover"
          :aria-label="codex.model"
          :disabled="busy"
          @change="setModel(($event.target as HTMLSelectElement).value)"
        >
          <option value="">Codex</option>
          <option v-if="selected && !models.some((item) => item.id === selected)" :value="selected">
            {{ selected }}
          </option>
          <option v-for="model in models" :key="model.id" :value="model.id">
            {{ model.name }}
          </option>
        </select>
        <strong v-else class="px-1 font-medium">Codex</strong>
      </div>
      <IconButton
        :label="t.clear"
        :disabled="busy"
        data-test-id="gpt-clear"
        class="size-6"
        @click="reset"
        ><icon-lucide-square-pen class="size-3.5"
      /></IconButton>
      <IconButton
        :label="common.close"
        data-test-id="gpt-close"
        class="size-6"
        @click="emit('close')"
        ><icon-lucide-x class="size-4"
      /></IconButton>
    </div>
    <div
      ref="feed"
      class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-3"
    >
      <div v-if="!turns.length" class="mt-auto grid shrink-0 grid-cols-2 gap-1.5">
        <Tip v-for="(label, name) in actions" :key="name" :label="t[name]">
          <button
            type="button"
            :class="chip"
            :data-gpt-suggest="name"
            :disabled="busy"
            @click="suggestion(name)"
          >
            <icon-lucide-list-minus
              v-if="name === 'shorten'"
              class="size-3.5 shrink-0 text-muted"
            />
            <icon-lucide-list-checks
              v-else-if="name === 'review'"
              class="size-3.5 shrink-0 text-muted"
            />
            <icon-lucide-notebook-pen
              v-else-if="name === 'script'"
              class="size-3.5 shrink-0 text-muted"
            />
            <icon-lucide-gallery-horizontal-end v-else class="size-3.5 shrink-0 text-muted" />
            <span>{{ t[label] }}</span>
          </button></Tip
        >
      </div>
      <article
        v-for="(turn, index) in turns"
        :key="index"
        data-gpt-turn
        class="flex shrink-0 flex-col gap-2.5 [overflow-wrap:anywhere]"
      >
        <p
          class="max-w-[92%] self-end rounded-xl rounded-ee-sm bg-hover px-3 py-2 whitespace-pre-wrap leading-5"
        >
          {{ turn.question }}
        </p>
        <div class="flex items-start gap-1">
          <p data-test-id="gpt-message" class="min-w-0 flex-1 whitespace-pre-wrap leading-5">
            {{ turn.message }}
          </p>
          <IconButton
            :label="t.askAgain"
            class="size-5"
            :disabled="busy"
            @click="
              prompt = turn.question;
              input?.focus()
            "
            ><icon-lucide-rotate-ccw class="size-3"
          /></IconButton>
          <IconButton
            :label="copied ? outline.copied : outline.copy"
            class="size-5"
            @click="copy(turn.message)"
            ><icon-lucide-copy class="size-3"
          /></IconButton>
        </div>
        <template v-if="!turn.done && (turn.edits.length || turn.slides.length)">
          <div v-if="turn.edits.length" class="flex flex-col gap-2">
            <strong class="text-2xs">{{ t.changes }} · {{ turn.edits.length }}</strong>
            <div
              v-for="item in turn.edits"
              :key="item.field.id"
              class="space-y-1.5 rounded-lg bg-hover p-2.5"
            >
              <label class="flex items-center gap-2 font-medium">
                <input v-model="item.checked" type="checkbox" class="accent-[#ff5c16]" />
                {{ item.field.kind === 'notes' ? t.notes : t.slideLabel }}
                {{ item.field.slide }}
              </label>
              <p
                v-if="item.field.value"
                class="max-h-24 overflow-y-auto text-2xs whitespace-pre-wrap text-muted line-through"
              >
                {{ item.field.value }}
              </p>
              <textarea
                v-model="item.text"
                :aria-label="t.editDraft"
                data-test-id="gpt-edit"
                rows="3"
                :class="edit"
              />
            </div>
            <button
              type="button"
              :class="primary"
              data-test-id="gpt-apply"
              :disabled="
                busy ||
                !turn.edits.some((item) => item.checked) ||
                turn.edits.some((item) => item.checked && !item.text.trim())
              "
              @click="apply(turn)"
            >
              {{ t.apply }}
            </button>
          </div>
          <div v-if="turn.slides.length" class="flex flex-col gap-2">
            <div class="flex items-center gap-2">
              <strong class="me-auto text-2xs">{{ t.newSlides }} · {{ turn.slides.length }}</strong>
              <select
                v-model="family"
                :class="control"
                :aria-label="outline.theme"
                data-test-id="gpt-theme"
              >
                <option v-for="opt in options" :key="opt.id" :value="opt.id">
                  {{ themeLabel(opt, names) }}
                </option>
              </select>
            </div>
            <div
              v-for="(slide, i) in turn.slides"
              :key="slide.id"
              class="overflow-hidden rounded-lg border border-border"
            >
              <div
                class="aspect-video overflow-hidden"
                :style="{ background: palette(theme, 'paper') }"
              >
                <SlidePreview
                  :theme="theme"
                  :design="planDesign(slide, i, turn.slides.length, theme)"
                />
              </div>
              <details class="p-2">
                <summary class="cursor-pointer text-2xs">{{ t.editDraft }}</summary>
                <input
                  v-model="slide.title"
                  :class="[edit, 'mt-2']"
                  :aria-label="outline.request"
                />
                <textarea
                  v-model="slide.body"
                  :class="[edit, 'mt-1']"
                  rows="3"
                  :aria-label="outline.bullet"
                />
                <textarea
                  v-model="slide.notes"
                  :class="[edit, 'mt-1']"
                  rows="2"
                  :aria-label="t.notes"
                  :placeholder="t.notes"
                />
              </details>
            </div>
            <p v-if="turn.slides.some(textTooLong)" class="text-2xs text-red-500">
              {{ outline.overflow }}
            </p>
            <button
              type="button"
              :class="primary"
              :disabled="busy || turn.slides.some((s) => !s.title.trim() || textTooLong(s))"
              data-test-id="gpt-insert"
              @click="insert(turn)"
            >
              {{ t.insert }}
            </button>
          </div>
          <button
            type="button"
            class="self-center text-2xs text-muted hover:text-surface"
            @click="turn.done = 'dismissed'"
          >
            {{ t.discard }}
          </button>
        </template>
        <p
          v-else-if="turn.done && turn.done !== 'dismissed'"
          class="flex items-center gap-1 text-2xs font-medium"
          data-test-id="gpt-done"
        >
          <icon-lucide-check class="size-3.5 text-emerald-500" />{{ t[turn.done] }}
        </p>
      </article>
    </div>
    <div
      class="flex max-h-[60%] shrink-0 flex-col gap-2 overflow-y-auto border-t border-border p-3"
    >
      <div v-if="status !== 'ready'" class="rounded-lg bg-hover p-2.5 text-2xs leading-4">
        {{ t[status] }}
        <button v-if="status !== 'checking'" type="button" class="text-accent" @click="check">
          {{ t.retry }}
        </button>
      </div>
      <div class="flex items-center gap-2">
        <select
          v-model="scope"
          data-test-id="gpt-scope"
          :class="[control, 'flex-1']"
          :disabled="busy"
          :aria-label="t.context"
        >
          <option v-for="value in scopes" :key="value" :value="value">{{ t[value] }}</option>
        </select>
        <label v-if="scope !== 'none'" class="flex items-center gap-1.5 text-2xs"
          ><input
            v-model="includeNotes"
            data-test-id="gpt-notes"
            type="checkbox"
            :disabled="busy"
            class="accent-[#ff5c16]"
          />{{ t.notes }}</label
        >
        <Tip :label="t.source"
          ><button
            type="button"
            class="grid size-7 shrink-0 place-items-center rounded-md text-muted hover:bg-hover hover:text-surface aria-expanded:bg-hover aria-expanded:text-surface"
            :aria-label="t.source"
            :aria-expanded="showContext"
            data-test-id="codex-preview"
            @click="showContext = !showContext"
          >
            <icon-lucide-eye class="size-4" /></button
        ></Tip>
      </div>
      <div
        v-show="showContext"
        class="max-h-36 space-y-1.5 overflow-y-auto rounded-md bg-hover p-2 text-2xs whitespace-pre-wrap text-muted [overflow-wrap:anywhere]"
        data-test-id="gpt-context"
      >
        <p class="font-medium text-surface">{{ t.source }}</p>
        <p v-if="prompt">{{ prompt }}</p>
        <p v-if="!context.targets.length">{{ t.noText }}</p>
        <p v-for="item in context.targets" :key="item.field.id">
          {{ item.field.slide }} · {{ item.field.kind === 'notes' ? t.notes + ' · ' : ''
          }}{{ item.field.value }}
        </p>
        <p v-if="source">{{ source }}</p>
        <strong v-if="history.length">{{ t.chat }}</strong>
        <div v-for="(part, i) in history" :key="i">
          <p class="font-medium">{{ part.question }}</p>
          <p>{{ part.answer }}</p>
        </div>
        <p class="border-t border-border pt-1.5">{{ t.privacy }}</p>
      </div>
      <p
        v-if="context.overflow || noSelection || error"
        role="alert"
        class="text-2xs leading-4 text-red-500"
      >
        {{ context.overflow ? t.tooMuch : noSelection ? t.noSelection : error }}
      </p>
      <div class="shrink-0 rounded-xl border border-border p-2 focus-within:border-accent">
        <div v-if="filename" class="flex items-center gap-2 bg-hover p-1 text-2xs">
          <span class="flex-1 truncate">{{ filename }}</span>
          <IconButton
            :label="t.remove"
            class="size-5"
            :disabled="busy"
            @click="filename = source = ''"
            ><icon-lucide-x class="size-3"
          /></IconButton>
        </div>
        <textarea
          ref="input"
          v-model="prompt"
          data-test-id="gpt-prompt"
          maxlength="4000"
          rows="3"
          :disabled="busy"
          :aria-label="t.question"
          :placeholder="t.question"
          class="w-full resize-none bg-transparent p-1 text-xs leading-4 outline-none"
          @keydown.enter.exact.prevent="!$event.isComposing && send()"
        />
        <div class="flex items-center gap-2">
          <input
            ref="picker"
            hidden
            type="file"
            accept=".txt,.md,.markdown,.csv,.tsv,.pdf,.docx,.pptx"
            @change="attach"
          />
          <IconButton :label="t.attach" class="size-7" :disabled="busy" @click="picker?.click()"
            ><icon-lucide-paperclip class="size-4"
          /></IconButton>
          <icon-lucide-loader-circle
            v-if="pending"
            class="size-3.5 animate-spin text-muted"
            role="status"
            :aria-label="t.thinking"
          />
          <IconButton
            v-if="pending"
            :label="t.stop"
            data-test-id="gpt-stop"
            class="ms-auto size-7 rounded-lg bg-hover"
            @click="stop"
            ><icon-lucide-square class="size-3.5"
          /></IconButton>
          <button
            v-else
            type="button"
            class="ms-auto grid size-7 place-items-center rounded-lg bg-[#ff5c16] text-white disabled:bg-hover disabled:text-muted"
            :disabled="!canSend"
            :aria-label="t.send"
            data-test-id="gpt-send"
            @click="send"
          >
            <icon-lucide-arrow-up class="size-4" />
          </button>
        </div>
      </div>
    </div>
  </section>
</template>
