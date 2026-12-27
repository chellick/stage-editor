<script setup lang="ts">
import { useFileDialog } from '@vueuse/core'
import { PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'
import {
  computed,
  nextTick,
  onDeactivated,
  onUnmounted,
  ref,
  useId,
  useTemplateRef,
  watch
} from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { useFontPicker } from '@open-pencil/vue/primitives/FontPicker'

import { installedFontsChanged, listFamilies } from '@/app/editor/fonts'
import { byFamily, favorites, recent, remember } from '@/app/editor/fonts/catalog'
import { systemFontCandidates, useSystemCyrillic } from '@/app/editor/fonts/cyrillic'
import { importFont, userFonts } from '@/app/editor/fonts/personal'
import {
  defaultFontFilters,
  filterFontFamilies,
  fontTabs,
  fontCategories,
  fontFaceFilters,
  fontSources,
  personalFaces,
  type FontTab,
  type FontFilter
} from '@/app/editor/fonts/picker'
import { remToPx } from '@/app/shell/root-font-size'
import { stageAction } from '@/app/stage/session'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import { useInlineSide } from '@/components/ui/direction/inline-side'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import AppPlaceholder from '@/components/ui/feedback/AppPlaceholder.vue'
import AppSkeleton from '@/components/ui/feedback/AppSkeleton.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import { useSelectUI } from '@/components/ui/select/select'

import SlideFontPickerList from './SlideFontPickerList.vue'

const { label, placeholder } = defineProps<{ label: string; placeholder?: string }>()
const modelValue = defineModel<string>({ required: true })
const emit = defineEmits<{ select: [family: string] }>()
const t = useMessages('typeLibrary')
const common = useMessages('common')
const search = useTemplateRef<{ focus: () => void }>('search')
const example = useTemplateRef<{ focus: () => void }>('example')
const listId = useId()
const side = useInlineSide('start')
const selectUI = useSelectUI({ trigger: 'h-full min-h-6 w-full min-w-0 rounded-md px-2 text-xs' })
const popup = usePopoverUI({
  content:
    'flex h-[28rem] max-h-[min(96dvh,var(--reka-popover-content-available-height))] w-[min(22rem,94vw)] flex-col overflow-hidden p-0 text-2xs'
})
const filters = ref(defaultFontFilters())
const active = ref(0)
const showSample = ref(false)
const sample = ref('')
const error = ref('')
const imported = ref('')
const busy = ref(false)
let session = 0

async function loadFamilies() {
  const stamp = session
  try {
    return await listFamilies()
  } catch {
    if (session === stamp) error.value = t.value.libraryIssue
    return []
  }
}

const { open, searchTerm, loading, filtered, families, select } = useFontPicker({
  modelValue,
  listFamilies: loadFamilies,
  onSelect(family) {
    remember(family)
    emit('select', family)
  }
})
const personal = computed(() => personalFaces(userFonts.value))
const { supported, checking } = useSystemCyrillic(() => {
  if (!open.value || loading.value || !filters.value.cyrillic || filters.value.tab === 'custom')
    return null
  return systemFontCandidates(families.value, byFamily.value, personal.value)
})
const rows = computed(() =>
  filterFontFamilies(filtered.value, filters.value, {
    systemCyrillic: supported.value,
    pack: byFamily.value,
    personal: personal.value,
    favorites: favorites.value,
    recent: recent.value
  })
)
const tabNames = computed(() => ({
  all: t.value.allTab,
  favorites: t.value.favorites,
  recent: t.value.recent,
  custom: t.value.myFiles
}))
const groups = computed(() => {
  function options(keys: readonly FontFilter[]) {
    return keys.map((value) => ({ value, label: t.value[value] }))
  }
  return [
    { options: options(['allStyles']) },
    { label: t.value.styleGroup, options: options(fontCategories) },
    { label: t.value.faceGroup, options: options(fontFaceFilters) },
    { label: t.value.source, options: options(fontSources) }
  ]
})
const hasFilter = computed(() => filters.value.filter !== 'allStyles' || filters.value.cyrillic)
const empty = computed(() => {
  const m = t.value
  if (!searchTerm.value.trim() && !hasFilter.value) {
    switch (filters.value.tab) {
      case 'custom':
        return { label: m.noImports, description: m.uploadHint }
      case 'favorites':
        return { label: m.noStars, description: m.starHint }
      case 'recent':
        return { label: m.noRecent, description: m.recentHint }
    }
  }
  return { label: m.noMatch, description: m.tryOther }
})
const rowHeight = computed(() => remToPx(showSample.value ? 3.25 : 2.375))

function focusSearch() {
  void nextTick(() => search.value?.focus())
}
function reset() {
  filters.value = defaultFontFilters()
  searchTerm.value = ''
  imported.value = ''
  error.value = ''
  focusSearch()
}
function switchTab(tab: FontTab) {
  filters.value.tab = tab
  imported.value = ''
  if (tab === 'all' && !rows.value.length) reset()
  else focusSearch()
}
function togglePreview() {
  showSample.value = !showSample.value
  if (showSample.value) void nextTick(() => example.value?.focus())
  else focusSearch()
}
function manage() {
  open.value = false
  void nextTick(() => stageAction('fonts'))
}
watch(
  open,
  (visible) => {
    session++
    if (!visible) return
    showSample.value = false
    reset()
  },
  { flush: 'sync' }
)
onDeactivated(() => {
  open.value = false
})
onUnmounted(() => {
  session++
})
watch([open, rows, loading], () => {
  const selected = searchTerm.value.trim()
    ? -1
    : rows.value.findIndex((row) => row.family === modelValue.value)
  active.value = Math.max(0, selected)
})
function navigate(event: KeyboardEvent) {
  if (event.isComposing || !rows.value.length || event.metaKey || event.ctrlKey || event.altKey)
    return
  const movement: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, PageDown: 6, PageUp: -6 }
  const by = movement[event.key]
  if (by === undefined && event.key !== 'Enter') return
  event.preventDefault()
  event.stopPropagation()
  if (by !== undefined)
    active.value = Math.max(0, Math.min(rows.value.length - 1, active.value + by))
  else if (rows.value[active.value]) select(rows.value[active.value].family)
}
const dialog = useFileDialog({ accept: '.ttf,.otf,.ttc,.otc,.woff2', multiple: true, reset: true })
async function upload(files: FileList | null) {
  if (!files?.length || busy.value || !open.value) return
  const stamp = session
  busy.value = true
  imported.value = ''
  error.value = ''
  const added = new Set<string>()
  const issues: string[] = []
  try {
    for (const file of Array.from(files)) {
      try {
        const row = await importFont(file)
        for (const face of row.faces) added.add(face.family)
      } catch (reason) {
        const message =
          reason instanceof Error && reason.message === t.value.tooLarge
            ? t.value.tooLarge
            : t.value.invalid
        issues.push(file.name + ' · ' + message)
      }
    }
    if (added.size) {
      installedFontsChanged()
      const refreshed = await loadFamilies()
      if (stamp !== session) return
      families.value = refreshed
      filters.value = { ...defaultFontFilters(), tab: 'custom' }
      searchTerm.value = ''
      imported.value = Array.from(added).join(', ')
      await nextTick()
      active.value = Math.max(
        0,
        rows.value.findIndex((row) => added.has(row.family))
      )
    }
    if (stamp !== session) return
    if (issues.length) error.value = issues.join(' · ')
    focusSearch()
  } finally {
    busy.value = false
  }
}
dialog.onChange(upload)
</script>

<template>
  <div data-test-id="font-picker-root" class="min-w-0">
    <AppPopoverRoot v-model:open="open">
      <PopoverTrigger as-child>
        <button
          type="button"
          data-test-id="font-picker-trigger"
          :aria-label="label"
          :class="selectUI.trigger"
        >
          <span class="truncate data-[mixed=true]:text-muted" :data-mixed="!modelValue">{{
            modelValue || placeholder
          }}</span>
          <icon-lucide-chevron-down :class="selectUI.chevron" />
        </button>
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent
          :class="popup.content"
          :side="side"
          :side-offset="12"
          :collision-padding="10"
          align="start"
          :aria-label="t.choose"
          data-test-id="slide-font-picker"
          @open-auto-focus.prevent="focusSearch"
          @dragover.prevent.stop
          @drop.prevent.stop="upload($event.dataTransfer?.files ?? null)"
        >
          <div class="flex shrink-0 items-center gap-2 border-b border-border px-3 py-1.5">
            <icon-lucide-search class="size-4 shrink-0 text-muted" />
            <AppInput
              ref="search"
              v-model="searchTerm"
              role="combobox"
              data-test-id="font-search"
              :aria-label="t.search"
              :placeholder="t.search"
              :aria-expanded="true"
              :aria-controls="listId"
              :aria-activedescendant="rows.length ? listId + '-' + active : undefined"
              aria-autocomplete="list"
              autocomplete="off"
              autocorrect="off"
              autocapitalize="off"
              spellcheck="false"
              class="h-7 min-w-0 grow border-none bg-transparent px-0 text-xs shadow-none outline-none"
              @keydown="navigate"
            />
            <IconButton
              v-if="searchTerm"
              data-test-id="font-search-clear"
              :label="t.clearSearch"
              class="size-6 shrink-0"
              @click="
                searchTerm = '';
                focusSearch()
              "
            >
              <icon-lucide-x class="size-3.5" />
            </IconButton>
            <span
              v-if="!loading"
              data-test-id="font-filter-count"
              class="text-3xs tabular-nums text-muted"
              role="status"
              >{{ rows.length }}</span
            >
          </div>
          <div
            class="flex shrink-0 items-center gap-0.5 px-2 pt-2"
            role="group"
            :aria-label="t.source"
          >
            <button
              v-for="tab in fontTabs"
              :key="tab"
              type="button"
              :data-font-tab="tab"
              :aria-pressed="filters.tab === tab"
              :aria-label="tab === 'all' ? t.all : tabNames[tab]"
              class="flex h-7 min-w-0 grow items-center justify-center truncate rounded-md px-1.5 font-medium text-muted hover:bg-hover aria-pressed:bg-accent/10 aria-pressed:text-accent"
              @click="switchTab(tab)"
            >
              <span class="truncate">{{ tabNames[tab] }}</span>
            </button>
          </div>
          <div class="flex shrink-0 items-center gap-1.5 border-b border-border p-2">
            <AppSelect
              v-model="filters.filter"
              :label="t.filter"
              :groups="groups"
              data-test-id="font-filter"
              :ui="{ trigger: 'h-7 min-w-0 flex-1 rounded-md bg-hover px-2' }"
            >
              <template #option="{ option }"
                ><span :data-font-filter="option.value">{{ option.label }}</span></template
              >
            </AppSelect>
            <button
              type="button"
              class="flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-muted hover:bg-hover aria-pressed:bg-accent/10 aria-pressed:text-accent"
              data-test-id="font-picker-cyrillic"
              :aria-pressed="filters.cyrillic"
              @click="filters.cyrillic = !filters.cyrillic"
            >
              <icon-lucide-check v-if="filters.cyrillic" class="size-3" />{{ t.cyrillic }}
            </button>
            <button
              type="button"
              class="flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-muted hover:bg-hover aria-pressed:bg-accent/10 aria-pressed:text-accent"
              data-test-id="font-sample-toggle"
              :aria-label="t.showSample"
              :aria-pressed="showSample"
              @click="togglePreview"
            >
              <icon-lucide-case-sensitive class="size-4" />{{ t.example }}
            </button>
          </div>
          <div v-if="showSample" class="shrink-0 p-2 pb-0">
            <AppInput
              v-model="sample"
              ref="example"
              data-test-id="font-sample-text"
              class="h-8 w-full text-xs"
              maxlength="160"
              :placeholder="t.sample"
              :aria-label="t.preview"
              @enter="focusSearch"
            />
          </div>
          <AppAlert
            v-if="error"
            :heading="t.uploadFailed"
            tone="error"
            :description="error"
            data-test-id="font-import-error"
            class="mx-2 mt-2 max-h-24 shrink-0 overflow-y-auto break-words"
          >
            <template #actions
              ><IconButton :label="common.close" class="size-6" @click="error = ''"
                ><icon-lucide-x class="size-3.5" /></IconButton
            ></template>
          </AppAlert>
          <p
            v-else-if="imported"
            data-test-id="font-import-success"
            role="status"
            class="shrink-0 truncate px-3 pt-2 text-success"
          >
            {{ t.added }} · {{ imported }}
          </p>
          <div
            v-if="(loading && !families.length) || (checking && !rows.length)"
            class="min-h-0 flex-1 overflow-hidden p-3"
            aria-busy="true"
          >
            <AppSkeleton v-for="i in 6" :key="i" class="mb-4 h-6 w-40" />
          </div>
          <SlideFontPickerList
            v-else-if="rows.length"
            :key="rowHeight"
            :rows="rows"
            :list-id="listId"
            :row-height="rowHeight"
            :active="active"
            :selected="modelValue"
            :personal="personal"
            :sample="showSample ? sample || t.sample : undefined"
            @select="select"
          />
          <div v-else class="flex min-h-0 flex-1 items-center overflow-y-auto">
            <AppPlaceholder
              :fill="false"
              size="compact"
              :label="empty.label"
              :description="empty.description"
              data-test-id="font-picker-empty"
              :ui="{ label: 'font-medium text-surface' }"
            >
              <template #icon><icon-lucide-type class="size-4" /></template>
              <template #action>
                <AppButton variant="outline" data-test-id="font-reset" @click="reset">{{
                  t.reset
                }}</AppButton>
              </template>
            </AppPlaceholder>
          </div>
          <div class="flex shrink-0 items-center gap-1 border-t border-border p-2">
            <AppButton
              :loading="busy"
              :disabled="loading"
              data-test-id="font-picker-add"
              @click="dialog.open()"
            >
              <icon-lucide-plus class="size-4 text-accent" />{{ t.upload }}
            </AppButton>
            <div class="ms-auto flex items-center gap-1">
              <IconButton
                v-if="hasFilter"
                class="size-7"
                :label="t.resetFilters"
                data-test-id="font-clear-filters"
                @click="reset"
                ><icon-lucide-list-restart class="size-4"
              /></IconButton>
              <IconButton
                class="size-7"
                :label="t.manage"
                data-test-id="font-manager"
                @click="manage"
                ><icon-lucide-settings-2 class="size-4"
              /></IconButton>
            </div>
          </div>
        </PopoverContent>
      </PopoverPortal>
    </AppPopoverRoot>
  </div>
</template>
