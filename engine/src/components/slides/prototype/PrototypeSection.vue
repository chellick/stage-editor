<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { useTemplateRef } from 'vue'

import type { SceneNode } from '@open-pencil/scene-graph'
import { readPrototype } from '@open-pencil/scene-graph/slides'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import { editPrototype } from '@/app/editor/slides/prototype/edit'
import { stageAction } from '@/app/stage/session'
import theme from '@/theme/slides/prototype'

import PrototypeImport from './PrototypeImport.vue'

const { node } = defineProps<{ node: SceneNode }>()
const store = useEditorStore()
const labels = useMessages('embedded')
const live = useMessages('live')
const media = useMessages('media')
const ui = tv(theme)()
const chooser = useTemplateRef('chooser')
const data = useSceneComputed(() => readPrototype(node))
function update(event: Event) {
  if (!(event.target instanceof HTMLSelectElement)) return
  const value = event.target.value
  editPrototype(
    store,
    node,
    value === 'FILL' || value === 'FIT' ? { fit: value } : { start: Number(value) },
    labels.value.start
  )
}
</script>
<template>
  <div v-if="data" :class="ui.section()" data-test-id="prototype-inspector">
    <div :class="ui.heading()">
      {{ live.prototype }}
      <button
        type="button"
        :class="ui.play()"
        data-test-id="prototype-play"
        @click="stageAction('present')"
      >
        <icon-lucide-play class="size-3" /> {{ live.play }}
      </button>
    </div>
    <label :class="ui.settings()">
      {{ labels.start }}
      <select
        :class="ui.select()"
        :value="data.start"
        data-test-id="prototype-restart"
        @change="update"
      >
        <option v-for="(frame, i) in data.frames" :key="i" :value="i">{{ frame.name }}</option>
      </select>
    </label>
    <label :class="ui.settings()">
      <input
        :class="ui.check()"
        type="checkbox"
        :checked="data.hints"
        @change="editPrototype(store, node, { hints: !data.hints }, labels.hints)"
      />
      {{ labels.hints }}
    </label>
    <div :class="ui.settings()">
      <select :class="ui.select()" :value="data.fit" :aria-label="media.fit" @change="update">
        <option value="FIT">{{ media.fit }}</option>
        <option value="FILL">{{ media.fill }}</option>
      </select>
      <button
        type="button"
        :class="ui.secondary()"
        data-test-id="prototype-replace"
        @click="chooser?.choose(node)"
      >
        <icon-lucide-refresh-cw class="size-3" />{{ labels.replace }}
      </button>
    </div>
    <PrototypeImport ref="chooser" />
  </div>
</template>
