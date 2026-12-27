<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { propertiesTab } from '@/app/ai/chat/panel'
import { useAppMenu } from '@/app/shell/menu/app-menu'
import { bindCanvasMenus } from '@/app/stage/menus'
import IconButton from '@/components/ui/button/IconButton.vue'
const mode = defineModel<boolean>({ required: true })
defineEmits<{ screen: []; play: [] }>()
const t = useMessages('stage')
const panels = useMessages('panels')
const { topMenus } = useAppMenu()
bindCanvasMenus(computed(() => topMenus.value.map((g) => ({ label: g.label, sub: g.items }))))
</script>
<template>
  <header
    data-test-id="design-header"
    class="flex shrink-0 flex-wrap items-center justify-between gap-1 border-s border-b border-border bg-panel px-2 py-2 text-2xs text-surface"
  >
    <div class="flex items-center gap-0.5">
      <button
        type="button"
        class="rounded-md px-2 py-1.5 font-medium text-muted hover:bg-hover aria-pressed:bg-hover aria-pressed:text-surface"
        :aria-pressed="!mode"
        data-test-id="design-edit"
        @click="
          mode = false;
          propertiesTab = 'design'
        "
      >
        {{ panels.design }}
      </button>
      <button
        type="button"
        class="rounded-md px-2 py-1.5 font-medium text-muted hover:bg-hover aria-pressed:bg-hover aria-pressed:text-surface"
        :aria-pressed="mode"
        data-test-id="design-prototype"
        @click="mode = true"
      >
        {{ t.flowTab }}
      </button>
    </div>
    <div class="flex items-center gap-1">
      <IconButton
        data-test-id="design-screen"
        class="size-7"
        :label="t.flowScreen"
        @click="$emit('screen')"
        ><icon-lucide-frame class="size-4"
      /></IconButton>
      <IconButton
        data-test-id="design-play"
        class="size-7 !bg-[#1675e6] !text-white hover:!bg-[#1462ba]"
        :label="t.flowPreview"
        @click="$emit('play')"
        ><icon-lucide-play class="size-3.5 fill-current"
      /></IconButton>
    </div>
  </header>
</template>
