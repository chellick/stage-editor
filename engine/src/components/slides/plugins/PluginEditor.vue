<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { scriptCompletion } from '@/app/editor/slides/plugins/complete'
import { example, exampleTypes } from '@/app/editor/slides/plugins/examples'
import type { Plugin } from '@/app/editor/slides/plugins/interface'
import {
  drafts,
  installed,
  removePlugin,
  saveDraft,
  savePlugin
} from '@/app/editor/slides/plugins/library'
import { configOf, parseConfig } from '@/app/editor/slides/plugins/parameters'
import { toast } from '@/app/shell/ui'
import { ownStageCommands, stageError } from '@/app/stage/session'
import IconButton from '@/components/ui/button/IconButton.vue'
import { AppDialog } from '@/components/ui/dialog'

const CodeEditor = defineAsyncComponent(() => import('@/components/code-editor/CodeEditor.vue'))
const script = defineModel<Plugin>({ required: true })
const { running, logs, failed } = defineProps<{
  running: boolean
  logs: string[]
  failed: boolean
}>()
const emit = defineEmits<{ close: []; run: []; clear: [] }>()
const tab = ref<'code' | 'html' | 'params' | 'help'>('code')
const config = ref('')
const configError = ref(false)
watch(
  [() => script.value.id, () => script.value.command],
  () => {
    const options = configOf(script.value)
    config.value = JSON.stringify({ ...options, parameters: options.parameters ?? [] }, null, 2)
    configError.value = false
  },
  { immediate: true }
)
function onConfig(value: string) {
  config.value = value
  const parsed = parseConfig(value)
  configError.value = !parsed
  if (!parsed) return
  const target =
    script.value.commands?.find((item) => item.command === script.value.command) ?? script.value
  target.parameters = parsed.parameters
  target.parameterOnly = parsed.parameterOnly
}
const t = useMessages('plugins')
const known = computed(() => installed.value.some((p) => p.id === script.value.id))
const valid = computed(
  () => !configError.value && !!script.value.name.trim() && !!script.value.code.trim()
)
const deleting = ref(false)
const panelFile = ref(script.value.primary ?? 'main')
const panelFiles = computed(() => [
  script.value.primary ?? 'main',
  ...Object.keys(script.value.panels ?? {})
])
const primary = computed(() => panelFile.value === (script.value.primary ?? 'main'))
const dirty = ref(false)
const stored = computed(
  () => !dirty.value && drafts.value.some((item) => item.id === script.value.id)
)
let timer: ReturnType<typeof setTimeout> | undefined
function cancel() {
  clearTimeout(timer)
  dirty.value = false
}
function flush() {
  if (!dirty.value) return
  cancel()
  void saveDraft(script.value).catch(stageError)
}
function changed() {
  clearTimeout(timer)
  dirty.value = true
  timer = setTimeout(flush, 450)
}
watch(
  script,
  (item, before) => {
    if (item.id === before.id) changed()
  },
  { deep: true, flush: 'sync' }
)
onBeforeUnmount(flush)
const source = computed({
  get: () =>
    tab.value === 'params'
      ? config.value
      : tab.value !== 'html'
        ? script.value.code
        : primary.value
          ? script.value.html
          : (script.value.panels?.[panelFile.value] ?? ''),
  set: (value) => {
    if (tab.value === 'params') onConfig(value)
    else if (tab.value !== 'html') script.value.code = value
    else if (primary.value) script.value.html = value
    else if (script.value.panels) script.value.panels[panelFile.value] = value
  }
})
watch(
  () => script.value.id,
  () => {
    tab.value = 'code'
    panelFile.value = script.value.primary ?? 'main'
    deleting.value = false
  }
)
async function save() {
  if (!valid.value) return
  cancel()
  try {
    await savePlugin(script.value)
    toast.info(t.value.saved)
  } catch (error) {
    changed()
    stageError(error)
  }
}
async function remove() {
  if (!deleting.value) {
    deleting.value = true
    return
  }
  cancel()
  try {
    await removePlugin(script.value.id)
    emit('close')
  } catch (error) {
    stageError(error)
  }
}
async function download() {
  try {
    const { exportPlugin } = await import('@/app/editor/slides/plugins/archive')
    await exportPlugin(script.value)
  } catch (error) {
    stageError(error)
  }
}
function pick(event: Event) {
  const element = event.target
  if (!(element instanceof HTMLSelectElement)) return
  const kind = exampleTypes.find((value) => value === element.value)
  if (kind) {
    flush()
    script.value = example(kind)
    emit('clear')
  }
  element.value = ''
}
function duplicate() {
  flush()
  script.value = {
    ...script.value,
    id: crypto.randomUUID(),
    name: script.value.name.slice(0, 118) + ' 2',
    panels: script.value.panels && { ...script.value.panels }
  }
  changed()
}
function handleShortcut(event: KeyboardEvent) {
  if (!event.metaKey && !event.ctrlKey) return
  if (event.key !== 'Enter' && event.key.toLowerCase() !== 's') return
  event.preventDefault()
  event.stopPropagation()
  if (event.key === 'Enter') {
    if (valid.value && !running) emit('run')
  } else void save()
}
ownStageCommands((command) => {
  if (command === 'close' && !running) emit('close')
  if (command === 'save' && !running) void save()
  if (command === 'save-as' && !running) void download()
  if (command === 'present' && valid.value && !running) emit('run')
  return true
})
const apiHelp = `// Slides
figma.getSlideGrid()             // SlideNode[][]
figma.createSlide(row?, column?)
figma.setSlideGrid(rows)
slide.getSlideTransition()
slide.setSlideTransition({ style: 'DISSOLVE', curve: 'EASE_OUT',
  duration: 0.4, timing: { type: 'ON_CLICK' } })

// Stage extensions
stage.currentSlide
stage.getTheme(slide)
await stage.setTheme(slide, stage.getThemeNames()[0])
stage.getLink(node)
stage.setLink(node, slide)
stage.createChart(data, { x: 120, y: 80 }, slide)
stage.createTable(data, {}, slide)
stage.getSelectedSlides()
stage.setCurrentSlide(slide)
stage.getNotes(slide)
stage.setNotes(slide, 'Notes')

// Layers
figma.currentPage.selection
figma.createText()    // also Rectangle, Ellipse, Frame, Vector, ...
await figma.loadFontAsync({family: 'Inter', style: 'Regular'})
node.fills = [figma.util.solidPaint('#FF5C16')]
slide.appendChild(node)
slide.findAll(n => n.type === 'TEXT')
node.clone()
node.resize(320, 80)
node.remove()
figma.group([a, b], slide)
await node.exportAsync({format: 'PNG'})

// Inputs (see Inputs tab)
figma.parameters.on('input', ({ query, key, result }) => {
  result.setSuggestions(['A', 'B'].filter(s => s.includes(query)))
})
figma.on('run', ({ command, parameters }) => console.log(parameters))
const clip = stage.getMediaInputs()[0]
const movie = stage.placeMedia(clip, { width: 1280 }, slide)
stage.setPlayback(movie, { autoplay: true, muted: true })
stage.setMediaAppearance(movie, {blur: 4, overlay: {r: 0, g: 0, b: .3, a: .2}})
stage.setMedia(slide, clip)
const video = await figma.createVideoAsync(bytes)
layer.fills = [{ type:'VIDEO', videoHash:video.hash, scaleMode:'FILL' }]

// Local plugins
figma.showUI(__html__, {width: 320, height: 240})
figma.ui.onmessage = async value => {}
figma.ui.postMessage(value)
figma.on('selectionchange', () => { console.log(figma.currentPage.selection.length) })
figma.on('documentchange', event => { console.log(event.documentChanges.length) })
figma.on('drop', event => {
  const file = event.files[0]
  if (!file) return true
  file.getBytesAsync().then(bytes => console.log(file.name, bytes.length))
  return false
})
figma.on('close', () => {})
figma.ui.resize(320, 420)
figma.showUI(__uiFiles__.main)
figma.command
await figma.clientStorage.setAsync('key', value)
figma.notify('Hello')
figma.closePlugin()`
</script>
<template>
  <AppDialog
    open
    :heading="t.editor"
    :description="t.hint"
    size="lg"
    height="tall"
    :show-close="!running"
    :ui="{ body: 'flex flex-col p-0', header: 'items-center', overlay: 'bg-black/20' }"
    @pointer-down-outside.prevent
    @update:open="
      (open) => {
        if (!open && !running) emit('close')
      }
    "
    @keydown.capture="handleShortcut"
  >
    <div class="flex h-12 shrink-0 items-center gap-1.5 border-b border-border px-3 text-2xs">
      <span class="flex size-7 items-center justify-center rounded-md bg-[#ffebe0] text-[#c33b0e]"
        ><icon-lucide-code-xml class="size-4"
      /></span>
      <input
        v-model="script.name"
        :aria-label="t.name"
        class="h-7 min-w-0 flex-1 rounded-md bg-transparent px-1.5 text-xs font-medium hover:bg-hover focus:bg-hover"
        maxlength="120"
        data-test-id="plugin-name"
      />
      <select
        class="h-7 shrink-0 rounded-md bg-hover px-2"
        v-model="script.design"
        :aria-label="t.editor"
        title="figma.editorType"
        data-test-id="plugin-compatibility"
      >
        <option :value="undefined" v-if="script.design === undefined" hidden>Slides API</option>
        <option :value="false">Slides API</option>
        <option :value="true">Design API</option>
      </select>
      <select
        class="h-7 rounded-md bg-hover px-2"
        :aria-label="t.example"
        data-test-id="plugin-example"
        @change="pick"
      >
        <option value="">{{ t.example }}</option>
        <option v-for="key in exampleTypes" :key="key" :value="key">{{ t[key] }}</option>
      </select>
      <IconButton :label="t.duplicate" class="size-7" @click="duplicate"
        ><icon-lucide-copy class="size-3.5"
      /></IconButton>
      <button
        type="button"
        data-test-id="plugin-export"
        class="flex h-7 items-center gap-1 rounded-md px-2 hover:bg-hover"
        @click="download"
      >
        <icon-lucide-download class="size-3.5" />{{ t.exportPlugin }}
      </button>
    </div>
    <div class="flex h-10 shrink-0 items-center gap-1 px-3 text-2xs">
      <button
        v-for="item in ['code', 'html', 'params', 'help'] as const"
        :key="item"
        type="button"
        :aria-pressed="tab === item"
        :data-plugin-tab="item"
        class="h-6 rounded-md px-2 hover:bg-hover aria-pressed:bg-hover aria-pressed:font-medium"
        @click="tab = item"
      >
        {{
          item === 'help'
            ? t.help
            : item === 'params'
              ? t.paramTitle
              : item === 'code'
                ? script.typescript
                  ? 'code.ts'
                  : 'code.js'
                : 'ui.html'
        }}
      </button>
      <select
        v-if="tab === 'code'"
        v-model="script.typescript"
        :disabled="running"
        :aria-label="t.sourceLanguage"
        :title="t.tsTitle"
        data-test-id="plugin-language"
        class="h-6 shrink-0 rounded-md bg-hover px-1"
      >
        <option v-if="script.typescript === undefined" :value="undefined" hidden>JS</option>
        <option :value="false">JS</option>
        <option :value="true">TS</option>
      </select>
      <select
        v-if="panelFiles.length > 1 && tab === 'html'"
        v-model="panelFile"
        :aria-label="t.switchPanel"
        data-test-id="plugin-current-file"
        class="h-6 max-w-36 rounded-md bg-hover px-1"
      >
        <option v-for="name in panelFiles" :key="name" :value="name">{{ name }}</option>
      </select>
      <span class="ms-auto flex items-center gap-1">
        <span v-if="stored" class="truncate text-muted" data-test-id="plugin-draft-saved">{{
          t.recovered
        }}</span>
        <template v-if="script.commands?.length">
          <span class="ms-2 text-muted">{{ t.command }}</span>
          <select
            v-model="script.command"
            class="h-6 max-w-40 rounded-md bg-hover px-1"
            :aria-label="t.command"
            data-test-id="plugin-current-command"
          >
            <option v-for="(command, i) in script.commands" :key="i" :value="command.command">
              {{ [command.group, command.name].filter(Boolean).join(' › ') }}
            </option>
          </select>
        </template>
      </span>
    </div>
    <div v-if="tab === 'help'" class="flex-1 overflow-auto p-4 text-xs leading-5">
      <p>{{ t.entry }}</p>
      <p class="mt-1 text-muted">{{ t.access }}</p>
      <pre class="mt-3 text-2xs" dir="ltr">{{ apiHelp }}</pre>
    </div>
    <div
      v-else
      class="flex min-h-0 flex-1 flex-col border-t border-border"
      data-test-id="plugin-source"
    >
      <p
        v-if="tab === 'params'"
        class="border-b border-border px-4 py-2 text-2xs"
        :class="configError ? 'text-red-500' : 'text-muted'"
      >
        {{ configError ? t.paramInvalid : t.paramHint }}
      </p>
      <p
        v-if="tab === 'code' && script.typescript"
        class="border-b border-border px-4 py-2 text-2xs text-muted"
      >
        {{ t.tsTitle }}
      </p>
      <CodeEditor
        :script-completion="tab === 'code' ? scriptCompletion : undefined"
        :key="script.id + tab + panelFile + (tab === 'params' ? script.command : '')"
        v-model="source"
        :label="
          tab === 'params'
            ? 'JSON'
            : tab === 'code'
              ? script.typescript
                ? 'TypeScript'
                : 'JavaScript'
              : 'HTML'
        "
        :language="tab !== 'html' ? 'react' : 'html-css'"
        :read-only="running"
      />
    </div>
    <div
      class="flex max-h-32 min-h-16 shrink-0 flex-col gap-1 overflow-auto border-t border-border bg-hover/50 px-4 py-2 text-2xs"
    >
      <div class="font-medium">{{ t.console }}</div>
      <pre
        dir="ltr"
        data-test-id="plugin-log"
        :data-error="failed"
        class="select-text whitespace-pre-wrap break-words text-muted data-[error=true]:text-[#e34930]"
        >{{ logs.length ? logs.join('\n') : t.noOutput }}</pre>
    </div>
    <template #footer-start>
      <button
        v-if="known"
        type="button"
        data-test-id="plugin-remove"
        class="h-8 rounded-md px-2 text-2xs text-[#e34930] hover:bg-hover"
        @click="remove"
      >
        {{ deleting ? t.confirm : t.remove }}
      </button>
    </template>
    <template #footer>
      <button
        type="button"
        data-test-id="plugin-save"
        :disabled="running || !valid"
        class="h-8 rounded-md border border-border px-3 text-2xs font-medium hover:bg-hover disabled:opacity-50"
        @click="save"
      >
        {{ t.save }}
      </button>
      <button
        type="button"
        data-test-id="plugin-run"
        :disabled="running || !valid"
        class="flex h-8 items-center gap-2 rounded-md bg-[#ff5c16] px-3 text-2xs font-medium text-white hover:bg-[#e34602] disabled:opacity-50"
        @click="emit('run')"
      >
        <icon-lucide-play class="size-3.5" />{{ running ? t.running : t.run
        }}<span class="opacity-85">⌘↵</span>
      </button>
    </template>
  </AppDialog>
</template>
