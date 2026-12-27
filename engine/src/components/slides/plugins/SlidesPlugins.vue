<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { texKeywords } from '@/app/editor/slides/graphics/tools'
import {
  builtinActions,
  pluginName,
  runBuiltin,
  type NativePlugin
} from '@/app/editor/slides/plugins/builtins'
import catalog from '@/app/editor/slides/plugins/catalog.json'
import { example } from '@/app/editor/slides/plugins/examples'
import type { Plugin } from '@/app/editor/slides/plugins/interface'
import {
  discardDraft,
  drafts,
  installed,
  lastKey,
  listPlugins,
  requestPlugin
} from '@/app/editor/slides/plugins/library'
import { stageError } from '@/app/stage/session'
import IconButton from '@/components/ui/button/IconButton.vue'

const store = useEditorStore()
const t = useMessages('plugins')
const help = useMessages('guide')
const loading = ref('')
const emit = defineEmits<{ close: [] }>()
const picker = useTemplateRef<HTMLInputElement>('picker')
const folder = useTemplateRef<HTMLInputElement>('folder')
const { query } = defineProps<{ query: string }>()
defineExpose({ runFirst })
const discarding = ref('')
function matches(...values: (string | undefined)[]) {
  const search = query.trim().toLocaleLowerCase()
  return !search || values.some((value) => value?.toLocaleLowerCase().includes(search))
}
const filtered = computed(() =>
  installed.value.filter(
    (item) => matches(item.name) || item.commands?.some((i) => matches(i.name, i.group, i.command))
  )
)
const native = computed(() => builtinActions.filter((id) => matches(pluginName(id), ...(id==='tex'?texKeywords:[]))))
const resume = computed(() => drafts.value.filter((item) => matches(item.name)))
const demos = computed(() =>
  [
    { id: 'chapter-map', name: 'Chapter map', detail: help.value.chapters },
    { id: 'showcase', name: 'Showcase', detail: help.value.showcase },
    { id: 'repeater', name: 'Repeater', detail: help.value.repeater },
    { id: 'page-meter', name: 'Page meter', detail: help.value.pageMeter }
  ].filter((row) => matches(row.name, row.id, row.detail))
)
const upstream = computed(() => catalog.filter((row) => matches(row.name, row.id)))
async function preview(id: string) {
  if (loading.value || ![...demos.value, ...upstream.value].some((row) => row.id === id)) return
  loading.value = id
  try {
    const { readPlugin } = await import('@/app/editor/slides/plugins/archive')
    const response = await fetch('/plugin-examples/' + id + '.zip')
    if (!response.ok) throw Error(help.value.sampleError)
    const source = await readPlugin(new File([await response.blob()], id + '.zip'))
    if (!picker.value?.isConnected) return
    open(source)
  } catch (error) {
    stageError(error)
  } finally {
    loading.value = ''
  }
}
function clearDraft(id: string) {
  if (discarding.value !== id) {
    discarding.value = id
    return
  }
  discarding.value = ''
  void discardDraft(id).catch(stageError)
}
function runFirst() {
  const item = filtered.value.at(0)
  if (item) {
    const command = item.commands?.find((entry) =>
      matches(entry.name, entry.command, entry.group)
    )?.command
    open(command ? { ...item, command } : item, false)
  } else if (resume.value[0]) open(resume.value[0])
  else if (native.value[0]) run(native.value[0])
  else if (demos.value[0]) void preview(demos.value[0].id)
  else if (upstream.value[0]) void preview(upstream.value[0].id)
}
async function fromFolder() {
  const target = folder.value
  if (!target?.files?.length) return
  const files = Array.from(target.files)
  target.value = ''
  try {
    const { readPluginFolder } = await import('@/app/editor/slides/plugins/archive')
    open(await readPluginFolder(files))
  } catch (error) {
    stageError(error)
  }
}
onMounted(() => {
  folder.value?.setAttribute('webkitdirectory', '')
  void listPlugins().catch(stageError)
})
function run(id: NativePlugin) {
  try {
    runBuiltin(store, id)
    localStorage.setItem(lastKey, id)
    emit('close')
  } catch (error) {
    stageError(error)
  }
}
function open(plugin: Plugin, edit = true) {
  emit('close')
  void nextTick(() => requestPlugin(plugin, edit))
}
async function load() {
  const target = picker.value
  const file = target?.files?.[0]
  if (!file || !target) return
  target.value = ''
  try {
    const { readPlugin } = await import('@/app/editor/slides/plugins/archive')
    open(await readPlugin(file))
  } catch (error) {
    stageError(error)
  }
}
</script>
<template>
  <div class="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain px-2 pb-2">
    <div class="flex shrink-0 items-center gap-1 px-2 py-1 text-muted">
      {{ t.installed }}
      <button
        type="button"
        class="ms-auto flex h-6 items-center gap-1 rounded px-2 text-surface hover:bg-hover"
        data-test-id="plugin-import"
        @click="picker?.click()"
      >
        <icon-lucide-upload class="size-3.5" />{{ t.importPlugin }}
      </button>
      <IconButton
        :label="t.folder"
        class="size-6"
        data-test-id="plugin-folder"
        @click="folder?.click()"
        ><icon-lucide-folder-open class="size-3.5"
      /></IconButton>
      <input
        ref="folder"
        hidden
        type="file"
        multiple
        :aria-label="t.project"
        @change="fromFolder"
      />
      <input ref="picker" hidden type="file" accept=".js,.mjs,.cjs,.ts,.zip" @change="load" />
      <button
        type="button"
        class="flex h-6 items-center gap-1 rounded bg-hover px-2 font-medium text-surface hover:bg-active"
        data-test-id="plugin-new"
        @click="open(example('ribbon'))"
      >
        <icon-lucide-plus class="size-3.5" />{{ t.newPlugin }}
      </button>
    </div>
    <template v-if="resume.length">
      <span class="px-2 pt-1 text-muted">{{ t.draft }}</span>
      <div
        v-for="item in resume"
        :key="item.id"
        class="flex h-8 shrink-0 items-center gap-2 rounded-md px-2 hover:bg-hover"
      >
        <button
          type="button"
          class="flex h-8 min-w-0 flex-1 items-center gap-2 text-start"
          :data-plugin-draft="item.id"
          :title="t.resume"
          @click="open(item)"
        >
          <icon-lucide-file-pen class="size-3.5 shrink-0 text-muted" /><span class="truncate">{{
            item.name || t.untitled
          }}</span>
        </button>
        <button
          type="button"
          class="flex h-6 items-center gap-1 rounded px-1 text-muted hover:text-[#e34930]"
          :aria-label="t.discardDraft"
          :title="t.discardDraft"
          :data-discard-draft="item.id"
          @click="clearDraft(item.id)"
        >
          <span v-if="discarding === item.id" class="text-[#e34930]">{{ t.confirm }}</span>
          <icon-lucide-trash-2 class="size-3.5" />
        </button>
      </div>
      <hr v-if="filtered.length" class="my-1 border-border" />
    </template>
    <template v-for="item in filtered" :key="item.id">
      <div class="flex shrink-0 items-center rounded-md px-2 hover:bg-hover">
        <button
          type="button"
          :data-local-plugin="item.id"
          class="flex h-11 min-w-0 flex-1 items-center gap-3 text-start"
          @click="open(item, false)"
        >
          <span
            class="flex size-7 shrink-0 items-center justify-center rounded-md bg-[#ffebe0] text-[#c33b0e]"
            ><icon-lucide-code-xml class="size-4"
          /></span>
          <span class="truncate">{{ item.name }}</span>
        </button>
        <IconButton :label="t.edit" :data-plugin-edit="item.id" class="size-6" @click="open(item)">
          <icon-lucide-settings-2 class="size-3.5" />
        </IconButton>
        <IconButton :label="t.run" class="size-6" @click="open(item, false)"
          ><icon-lucide-play class="size-3.5"
        /></IconButton>
      </div>
      <template v-for="(command, i) in item.commands" :key="i">
        <button
          v-if="matches(command.name, command.command, command.group, item.name)"
          type="button"
          :data-plugin-command="command.command"
          class="ms-9 flex h-7 shrink-0 items-center gap-2 rounded-md pe-2 ps-2 text-start hover:bg-hover"
          @click="open({ ...item, command: command.command }, false)"
        >
          <span class="truncate"
            ><span v-if="command.group" class="text-muted">{{ command.group }} › </span
            >{{ command.name }}</span
          >
          <icon-lucide-play class="ms-auto size-3 shrink-0 text-muted" />
        </button>
      </template>
    </template>
    <p
      v-if="
        query &&
        !native.length &&
        !filtered.length &&
        !resume.length &&
        !demos.length &&
        !upstream.length
      "
      class="my-4 text-center text-muted"
    >
      {{ t.noMatches }}
    </p>
    <span v-if="demos.length" class="border-t border-border px-2 pt-2 pb-1 text-muted">{{
      help.samples
    }}</span>
    <button
      v-for="row in demos"
      :key="row.id"
      type="button"
      class="flex h-11 shrink-0 items-center gap-3 rounded-md px-2 text-start hover:bg-hover"
      :data-example-plugin="row.id"
      :title="help.sampleHint"
      :disabled="!!loading"
      @click="preview(row.id)"
    >
      <span class="grid size-7 shrink-0 place-items-center rounded-md bg-[#e1f3ff] text-[#137bbc]">
        <icon-lucide-list-tree v-if="row.id === 'chapter-map'" class="size-4" />
        <icon-lucide-gauge v-else-if="row.id === 'page-meter'" class="size-4" />
        <icon-lucide-clapperboard v-else-if="row.id === 'showcase'" class="size-4" />
        <icon-lucide-layout-grid v-else class="size-4" />
      </span>
      <span class="flex min-w-0 flex-1 flex-col gap-0.5"
        ><span>{{ row.name }}</span
        ><span class="truncate text-2xs text-muted">{{ row.detail }}</span></span
      >
      <icon-lucide-code-xml class="size-3.5 shrink-0 text-muted" />
    </button>
    <span v-if="native.length" class="mt-1 border-t border-border px-2 pt-3 pb-1 text-muted">{{
      t.builtins
    }}</span>
    <button
      v-for="id in native"
      :key="id"
      :data-plugin="id"
      type="button"
      class="flex h-11 shrink-0 items-center gap-3 rounded-md px-2 text-start hover:bg-hover"
      @click="run(id)"
    >
      <span class="flex size-7 items-center justify-center rounded-md bg-[#eee8ff] text-[#53409a]">
        <icon-lucide-qr-code v-if="id === 'qr'" class="size-4" />
        <icon-lucide-sigma v-else-if="id === 'tex'" class="size-4" />
        <icon-lucide-pen-tool v-else-if="id === 'trace'" class="size-4" />
        <icon-lucide-blend v-else-if="id === 'mesh'" class="size-4" />
        <icon-lucide-grip v-else-if="id === 'pattern'" class="size-4" />
        <icon-lucide-list-ordered v-else-if="id === 'numbers'" class="size-4" />
        <icon-lucide-chart-no-axes-column-increasing v-else-if="id === 'progress'" class="size-4" />
        <icon-lucide-layout-grid v-else class="size-4" />
      </span>
      {{ pluginName(id) }}<icon-lucide-play class="ms-auto size-3.5" />
    </button>
    <span
      v-if="upstream.length"
      class="mt-1 flex items-center justify-between border-t border-border px-2 pt-3 pb-1 text-muted"
      >{{ help.moreExamples }}<span class="text-2xs">MIT · {{ upstream.length }}</span></span
    >
    <button
      v-for="row in upstream"
      :key="row.id"
      type="button"
      class="flex h-8 shrink-0 items-center gap-2 rounded-md px-2 text-start hover:bg-hover"
      :data-example-plugin="row.id"
      :title="help.sampleHint"
      :disabled="!!loading"
      @click="preview(row.id)"
    >
      <icon-lucide-file-code class="size-3.5 shrink-0 text-muted" /><span class="truncate">{{
        row.name
      }}</span>
      <icon-lucide-chevron-right class="ms-auto size-3.5 shrink-0 text-muted" />
    </button>
  </div>
</template>
