<script setup lang="ts">
import { computed,ref } from 'vue'
import {useLocalStorage} from '@vueuse/core'
import {byFamily,favorites,recent,remember,toggleFavorite} from '@/app/editor/fonts/catalog'
import {userFonts} from '@/app/editor/fonts/personal'
import FontSample from './FontSample.vue'

import { WEB_FONT_PROVIDER_IDS, type FontFamilyOption } from '@open-pencil/core/text'
import { useMessages } from '@open-pencil/vue/i18n'
import { FontPickerRoot, type FontPickerUI } from '@open-pencil/vue/primitives/FontPicker'

import {
  listFamilies,
  loadFont,
  localFontAccessState,
  requestLocalFontAccess
} from '@/app/editor/fonts'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import { useSelectUI } from '@/components/ui/select/select'

const t = useMessages('typeLibrary')
const filters=['all','favorites','recent','custom','packOnly','sans','serif','display','hand','mono'] as const
const filter=ref<string>('all')
const cyrillic=useLocalStorage('stage:cyrillic-only',false)
const showSample=ref(false)
const sample=ref('')
const personal=computed(()=>new Set(userFonts.value.flatMap(f=>f.faces.map(face=>face.family))))
function transform(items:FontFamilyOption[]){
  const kind=filter.value
  if(kind==='all'&&!cyrillic.value)return items
  const rows=items.filter(({family})=>{
    const row=byFamily.value.get(family)
    if(cyrillic.value&&family!=='Inter'&&!row?.cyrillic)return false
    if(kind==='favorites')return favorites.value.has(family)
    if(kind==='recent')return recent.value.has(family)
    if(kind==='custom')return personal.value.has(family)
    if(kind==='packOnly')return !!row||family==='Inter'
    return kind==='all'||row?.category===kind
  })
  if(kind==='recent')rows.sort((a,b)=>(recent.value.get(a.family)??100)-(recent.value.get(b.family)??100))
  return rows
}
function picked(name:string){
  remember(name)
  emit('select',name)
}
const panels = useMessages('panels')
const pickerMessages = useMessages('panels/pickers')
/** The placeholder shows while no family is set, such as Mixed for texts in different fonts. */
const { label: labelProp, placeholder } = defineProps<{ label?: string; placeholder?: string }>()
const label = computed(() => labelProp ?? panels.value.fontFamily)
const modelValue = defineModel<string>({ required: true })
const emit = defineEmits<{ select: [family: string] }>()

const cls = usePopoverUI({
  content: 'w-[var(--reka-combobox-trigger-width)] min-w-72 overflow-hidden p-0'
})
const selectCls = useSelectUI({
  trigger: 'w-full rounded px-2 py-1 text-xs',
  item: 'w-full h-auto gap-2 px-3 py-0 text-sm leading-tight'
})

const ui = computed<FontPickerUI>(() => ({
  trigger: selectCls.trigger,
  content: cls.content,
  item: selectCls.item+(showSample.value?' h-[48px]!':' h-[36px]!'),
  search:
    'w-full border-b border-border bg-transparent px-3 py-2 text-sm text-surface outline-none placeholder:text-muted',
  empty: 'px-2 py-3 text-center text-xs text-muted',
  emptyAction:
    'mt-2 rounded bg-accent px-2 py-1 text-xs font-medium text-on-accent disabled:opacity-50'
}))

const previewFontLoads = new Set<string>()

const localFontAccess = {
  state: localFontAccessState,
  load: requestLocalFontAccess
}

function loadPreviewFont(family: string, source: string) {
  if (!WEB_FONT_PROVIDER_IDS.includes(source as (typeof WEB_FONT_PROVIDER_IDS)[number])) return
  if (previewFontLoads.has(family)) return
  previewFontLoads.add(family)
  void loadFont(family)
}
</script>

<template>
  <FontPickerRoot
    v-model="modelValue"
    data-test-id="font-picker-root"
    :list-families="listFamilies"
    :filter-families="transform"
    :item-height="showSample?48:36"
    :filter-active="filter!=='all'||cyrillic"
    :local-font-access="localFontAccess"
    :ui="ui"
    :search-placeholder="pickerMessages.searchFonts"
    :empty-search-text="pickerMessages.noFontsFound"
    :empty-fonts-text="pickerMessages.noLocalFontsAvailable"
    :empty-fonts-hint="pickerMessages.localFontsAccessHint"
    @select="picked"
  >
    <template #trigger>
      <button
        type="button"
        data-test-id="font-picker-trigger"
        :aria-label="label"
        :class="selectCls.trigger"
      >
        <span class="truncate" :class="{ 'text-muted': !modelValue }">{{
          modelValue || placeholder
        }}</span>
        <icon-lucide-chevron-down :class="selectCls.chevron" />
      </button>
    </template>

    <template #filters="{count}">
      <div class="flex items-center gap-1 border-b border-border p-1.5 text-2xs" @keydown.stop @click.stop>
        <select v-model="filter" data-test-id="font-filter" class="h-6 min-w-0 flex-1 truncate rounded bg-hover px-1" :aria-label="t.filter">
          <option v-for="name in filters" :key="name" :value="name">{{t[name]}}</option>
        </select>
        <button type="button" class="h-6 rounded px-1.5 text-muted hover:bg-hover aria-pressed:bg-accent/10 aria-pressed:text-accent" data-test-id="font-picker-cyrillic"
          :aria-pressed="cyrillic" @mousedown.prevent @click="cyrillic=!cyrillic">{{t.cyrillic}}</button>
        <button type="button" class="h-6 rounded px-1.5 text-muted hover:bg-hover aria-pressed:bg-accent/10 aria-pressed:text-accent" data-test-id="font-sample-toggle" :title="t.showSample"
          :aria-pressed="showSample" @mousedown.prevent @click="showSample=!showSample">Aa</button>
        <span data-test-id="font-filter-count" class="min-w-6 pe-0.5 text-end text-3xs tabular-nums text-muted">{{count}}</span>
      </div>
      <input v-if="showSample" v-model="sample" data-test-id="font-sample-text" class="h-9 w-full border-b border-border bg-transparent px-3 text-xs outline-none focus:border-accent" maxlength="160" :placeholder="t.sample" :aria-label="t.preview" @keydown.stop @click.stop/>
    </template>
    <template #item="{ family, selected, source }">
      <div
        data-test-id="font-picker-item"
        class="flex min-w-0 flex-1 items-center gap-2"
        :data-name="family" @vue:mounted="loadPreviewFont(family, source)"
      >
        <icon-lucide-check v-if="selected" class="size-3 shrink-0 text-primary" />
        <span v-else class="size-3 shrink-0" />
        <div class="min-w-0 flex-1" :title="family">
          <span v-if="showSample" class="block truncate font-sans text-3xs text-muted">{{family}}</span>
          <FontSample :family="family" class="text-[0.9375rem] leading-5" :text="showSample?(sample||t.sample):family"/>
        </div>
        <span class="ms-auto shrink-0 rounded px-1 font-sans text-4xs text-muted">
          {{personal.has(family)?t.personalBadge:byFamily.has(family)?'Google':source==='local'?t.device:source}}
        </span>
        <button type="button" tabindex="-1" data-test-id="font-pin"
          class="flex size-5 shrink-0 items-center justify-center rounded text-muted hover:bg-active"
          :aria-label="favorites.has(family)?t.removeFavorite:t.addFavorite" :aria-pressed="favorites.has(family)"
          @pointerdown.stop.prevent @pointerup.stop @click.stop.prevent="toggleFavorite(family)">
          <icon-lucide-star class="size-3.5" :class="{'fill-current text-[#ff5c16]':favorites.has(family)}"/>
        </button>
      </div>
    </template>
  </FontPickerRoot>
</template>
