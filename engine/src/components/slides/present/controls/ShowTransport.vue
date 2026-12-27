<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref } from 'vue'

import type { EditorState } from '@open-pencil/core'
import { useMessages } from '@open-pencil/vue/i18n'

import type { ShowControl } from '@/app/editor/present/show'
import { openPresenterWindow } from '@/app/editor/present/window'
import Tip from '@/components/ui/overlay/Tip.vue'
import theme from '@/theme/slides/show'

import ShowBar from './ShowBar.vue'
import ShowDialog from './ShowDialog.vue'

const { status, show } = defineProps<{
  status: NonNullable<EditorState['presentation']>
  show: ShowControl
}>()
const ui = tv(theme)()
const messages = useMessages('slides')
const labels = useMessages('showTools')
const { board, digits, visible, panel } = show
const hover = ref(false)
const shown = computed(() => visible.value || hover.value)
</script>
<template>
  <div v-if="digits" role="status" :class="ui.toast()" data-test-id="show-jump">
    {{ labels.jump }} {{ digits }}
  </div>
  <ShowDialog
    v-if="panel"
    :panel="panel"
    :slides="status.slideIds"
    :index="status.index"
    @close="show.toggle(null)"
    @jump="show.command({ type: 'slide', index: $event })"
  />
  <div
    v-else
    :class="ui.dock()"
    :data-visible="shown"
    data-test-id="show-transport"
    @pointerenter="hover = true"
    @pointerleave="
      hover = false;
      show.wake()
    "
  >
    <ShowBar :board="board" :shown="shown" @command="show.command">
      <template #counter>
        <Tip :label="labels.overview + ' (G)'"
          ><button
            type="button"
            :class="ui.counter()"
            data-test-id="show-overview"
            :aria-label="labels.overview"
            @click="show.toggle('overview')"
          >
            <icon-lucide-layout-grid class="me-1 size-3.5" />
            {{ status.index + 1 }} <span class="text-white/50">/</span> {{ status.slideIds.length }}
            <span
              v-if="status.steps"
              class="ms-1 flex gap-0.5"
              :aria-label="
                messages.buildStep({ played: String(status.played), steps: String(status.steps) })
              "
            >
              <span
                v-for="i in Math.min(status.steps, 8)"
                :key="i"
                class="size-1 rounded-full bg-white/25"
                :class="{
                  '!bg-[#ff5c16]':
                    i <= Math.ceil((status.played / status.steps) * Math.min(status.steps, 8))
                }"
              />
            </span></button
        ></Tip>
      </template>
      <Tip :label="messages.presenterView"
        ><button
          type="button"
          :class="ui.action()"
          :aria-label="messages.presenterView"
          data-test-id="show-notes"
          @click="openPresenterWindow(status.id, messages.presenterView)"
        >
          <icon-lucide-panels-top-left class="size-4" /></button
      ></Tip>
      <Tip :label="labels.shortcuts + ' (?)'"
        ><button
          type="button"
          :class="ui.action()"
          :aria-label="labels.shortcuts"
          @click="show.toggle('shortcuts')"
        >
          <icon-lucide-keyboard class="size-4" /></button
      ></Tip>
      <Tip :label="messages.exitPresentation + ' (Esc)'"
        ><button
          type="button"
          :class="ui.action()"
          :aria-label="messages.exitPresentation"
          @click="show.command({ type: 'stop' })"
        >
          <icon-lucide-x class="size-4" /></button
      ></Tip>
    </ShowBar>
  </div>
</template>
