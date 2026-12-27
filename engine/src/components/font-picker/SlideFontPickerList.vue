<script setup lang="ts">
import { useVirtualList } from '@vueuse/core'
import { computed, nextTick, onMounted, watch } from 'vue'

import { WEB_FONT_PROVIDER_IDS, type FontFamilyOption } from '@open-pencil/core/text'
import { useMessages } from '@open-pencil/vue/i18n'

import { loadFont } from '@/app/editor/fonts'
import { byFamily, favorites, toggleFavorite } from '@/app/editor/fonts/catalog'
import IconButton from '@/components/ui/button/IconButton.vue'

import FontSample from './FontSample.vue'

const { rows, active, selected, rowHeight, sample, personal, listId } = defineProps<{
  rows: FontFamilyOption[]
  selected: string
  rowHeight: number
  active: number
  listId: string
  sample?: string
  personal: ReadonlyMap<string, { style: string }[]>
}>()
const emit = defineEmits<{ select: [family: string] }>()
const t = useMessages('typeLibrary')
const { list, containerProps, wrapperProps } = useVirtualList(
  computed(() => rows),
  {
    itemHeight: rowHeight,
    overscan: 3
  }
)

async function reveal() {
  await nextTick()
  const viewport = containerProps.ref.value
  if (!viewport) return
  const top = active * rowHeight
  const bottom = top + rowHeight
  if (Math.abs(viewport.scrollTop - top) > viewport.clientHeight * 2) {
    viewport.scrollTop = Math.max(
      0,
      top - Math.floor(viewport.clientHeight / (rowHeight * 2)) * rowHeight
    )
  } else if (top < viewport.scrollTop) viewport.scrollTop = top
  else if (bottom > viewport.scrollTop + viewport.clientHeight)
    viewport.scrollTop = bottom - viewport.clientHeight
}
watch([() => active, () => rows], reveal)
onMounted(reveal)

function badge({ family, source }: FontFamilyOption) {
  if (personal.has(family)) return t.value.personalBadge
  if (family === 'Inter' || source === 'bundled') return t.value.builtIn
  if (byFamily.value.has(family)) return 'Google'
  return source === 'local' ? t.value.device : source
}

// The bundled catalog uses FontSample's temporary CSS faces. Imported files
// and enabled web providers are fetched only for visible virtual rows.
function loadVisible({ family, source }: FontFamilyOption) {
  const local = personal.get(family)?.[0]
  if (local || WEB_FONT_PROVIDER_IDS.some((id) => id === source)) {
    void loadFont(family, local?.style).catch(() => undefined)
  }
}
</script>
<template>
  <div
    v-bind="containerProps"
    :id="listId"
    role="listbox"
    :aria-label="t.family"
    data-test-id="font-picker-list"
    class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1.5"
  >
    <div v-bind="wrapperProps">
      <div
        v-for="{ data, index } in list"
        :key="data.family"
        data-test-id="font-picker-item"
        :data-name="data.family"
        :id="listId + '-' + index"
        role="option"
        :aria-selected="selected === data.family"
        :aria-setsize="rows.length"
        :aria-posinset="index + 1"
        :data-active="index === active"
        :style="{ height: rowHeight + 'px' }"
        class="flex min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 hover:bg-hover data-[active=true]:bg-accent/10"
        @vue:mounted="loadVisible(data)"
        @mousedown.prevent
        @click="emit('select', data.family)"
      >
        <icon-lucide-check
          class="size-3.5 shrink-0 text-accent data-[visible=false]:invisible"
          :data-visible="selected === data.family"
        />
        <div class="min-w-0 flex-1">
          <span v-if="sample" class="block truncate text-3xs text-muted">{{ data.family }}</span>
          <FontSample
            :family="data.family"
            :personal="personal.has(data.family)"
            :text="sample || data.family"
            class="text-[0.9375rem] leading-5"
          />
        </div>
        <span class="max-w-18 shrink-0 truncate text-3xs text-muted">{{ badge(data) }}</span>
        <IconButton
          data-test-id="font-pin"
          class="size-6 shrink-0"
          :label="favorites.has(data.family) ? t.removeFavorite : t.addFavorite"
          toggle
          :active="favorites.has(data.family)"
          @pointerdown.stop.prevent
          @click.stop.prevent="toggleFavorite(data.family)"
        >
          <icon-lucide-star
            class="size-3.5 text-muted data-[pinned=true]:fill-current data-[pinned=true]:text-accent"
            :data-pinned="favorites.has(data.family)"
          />
        </IconButton>
      </div>
    </div>
  </div>
</template>
