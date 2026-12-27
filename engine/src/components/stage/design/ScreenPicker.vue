<script setup lang="ts">
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { useEditorStore } from '@/app/editor/active-store'
import { addScreens, sizes, type Preset } from '@/app/editor/design/screens'
import IconButton from '@/components/ui/button/IconButton.vue'

const emit = defineEmits<{ close: [] }>()
const store = useEditorStore()
const t = useMessages('stage')
function add(preset: Preset) {
  addScreens(store, preset)
  emit('close')
}
</script>
<template>
  <div
    data-test-id="design-picker"
    class="absolute top-[47%] left-1/2 z-10 flex max-h-[78%] w-[25rem] max-w-[94%] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 overflow-auto rounded-xl border border-border bg-panel p-4 text-xs text-surface shadow-xl"
    @keydown.esc.stop="emit('close')"
  >
    <div class="flex items-center justify-between">
      <strong class="font-semibold">{{ t.flowScreen }}</strong
      ><IconButton :label="t.flowBlank" data-test-id="design-blank" @click="emit('close')"
        ><icon-lucide-x class="size-4"
      /></IconButton>
    </div>
    <div class="grid grid-cols-2 gap-2">
      <button
        v-for="([w, h], key) in sizes"
        :key="key"
        type="button"
        class="flex min-w-0 items-center gap-3 rounded-lg bg-hover/60 px-3 py-3 text-start hover:bg-hover"
        v-test-id="'design-' + key.slice(4).toLowerCase()"
        @click="add(key)"
      >
        <icon-lucide-smartphone v-if="key === 'flowPhone'" class="size-5" />
        <icon-lucide-tablet v-else-if="key === 'flowTablet'" class="size-5" />
        <icon-lucide-laptop v-else-if="key === 'flowLaptop'" class="size-5" />
        <icon-lucide-monitor v-else class="size-5" />
        <span class="flex flex-col gap-1"
          ><span class="font-medium">{{ t[key] }}</span
          ><span class="text-2xs text-muted">{{ w }} × {{ h }}</span></span
        >
      </button>
    </div>
    <h3 class="mt-1 text-2xs font-medium text-muted">{{ t.flowStarter }}</h3>
    <div class="grid grid-cols-2 gap-2">
      <button
        type="button"
        class="group flex flex-col gap-2 text-start font-medium"
        data-test-id="design-app"
        @click="add('flowApp')"
      >
        <img
          src="@/assets/design-phone.svg"
          class="w-full rounded-lg bg-[#c4acf9] group-hover:brightness-110"
          alt=""
        />{{ t.flowApp }}
      </button>
      <button
        type="button"
        class="group flex flex-col gap-2 text-start font-medium"
        data-test-id="design-site"
        @click="add('flowSite')"
      >
        <img
          src="@/assets/design-site.svg"
          class="w-full rounded-lg bg-[#DAFA62] group-hover:brightness-110"
          alt=""
        />{{ t.flowSite }}
      </button>
      <button
        type="button"
        class="col-span-2 flex items-center gap-3 rounded-lg bg-hover/60 px-3 py-2 font-medium hover:bg-hover"
        data-test-id="design-demo"
        @click="add('flowDemo')"
      >
        <icon-lucide-toggle-right class="size-5" />{{ t.flowDemo }}
        <span class="ms-auto text-2xs text-muted">Smart Animate</span>
      </button>
    </div>
  </div>
</template>
