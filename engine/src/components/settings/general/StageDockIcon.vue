<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { stageHost, type DockIcon } from '@/app/stage/host'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import Tip from '@/components/ui/overlay/Tip.vue'

const stage = useMessages('stage')
const current = ref<DockIcon>()
const busy = ref(false)
const failed = ref(false)
const colors = ['orange', 'blue', 'violet', 'green', 'pink', 'graphite'] as const
const labels = {
  orange: 'dockOrange',
  blue: 'dockBlue',
  violet: 'dockViolet',
  green: 'dockGreen',
  pink: 'dockPink',
  graphite: 'dockGraphite'
} as const
async function select(name?: string) {
  if (!stageHost || busy.value) return
  busy.value = true
  failed.value = false
  try {
    current.value = await (name ? stageHost.dockSet(name) : stageHost.dockCurrent())
  } catch {
    failed.value = true
  } finally {
    busy.value = false
  }
}
onMounted(() => select())
</script>

<template>
  <SettingsSection v-if="stageHost" data-test-id="dock-settings">
    <template #title>{{ stage.dockTitle }}</template>
    <div class="flex flex-wrap items-center gap-2" role="group" :aria-label="stage.dockTitle">
      <Tip v-for="name in colors" :key="name" :label="stage[labels[name]]">
        <button
          type="button"
          class="rounded-xl outline-offset-1 hover:bg-hover aria-pressed:outline-2 aria-pressed:outline-accent"
          :disabled="busy"
          :data-test-id="'dock-' + name"
          :aria-pressed="current?.name === name"
          :aria-label="stage[labels[name]]"
          @click="select(name)"
        >
          <img
            :src="'/stage-icons/' + name + '.png'"
            alt=""
            class="size-12"
            draggable="false"
          /></button
      ></Tip>
      <Tip :label="stage.dockHint">
        <button
          type="button"
          :disabled="busy"
          data-test-id="dock-custom"
          :aria-pressed="current?.name === 'custom'"
          class="flex h-12 items-center gap-1.5 rounded-xl border border-border px-2 text-xs hover:bg-hover aria-pressed:outline-2 aria-pressed:outline-accent"
          @click="select('custom')"
        >
          <img v-if="current?.preview" :src="current.preview" alt="" class="size-8 rounded-md" />
          <icon-lucide-image-plus v-else class="size-4" />
          {{ stage.dockCustom }}
        </button></Tip
      >
    </div>
    <button
      v-if="current && current.name !== 'orange'"
      type="button"
      data-test-id="dock-reset"
      class="self-start text-xs text-accent hover:underline"
      :disabled="busy"
      @click="select('orange')"
    >
      {{ stage.dockReset }}
    </button>
    <p v-if="failed" role="alert" class="text-xs text-danger">{{ stage.dockError }}</p>
  </SettingsSection>
</template>
