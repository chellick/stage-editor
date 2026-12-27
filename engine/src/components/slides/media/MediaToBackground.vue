<script setup lang="ts">
import type { SceneNode } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import { canEditMedia, useMediaAsBackground } from '@/app/editor/slides/media/actions'
import AppButton from '@/components/ui/button/AppButton.vue'

const { node } = defineProps<{ node: SceneNode }>()
const store = useEditorStore()
const labels = useMessages('media')
const available = useSceneComputed(
  () =>
    node.type === 'RECTANGLE' &&
    !node.childIds.length &&
    !!store.graph.closest(node.id, (parent) => parent.type === 'SLIDE')
)
const editable = useSceneComputed(() => canEditMedia(store, node))
</script>

<template>
  <AppButton
    v-if="available"
    size="xs"
    variant="outline"
    :disabled="!editable"
    @click="useMediaAsBackground(store, node.id)"
  >
    <template #leading><icon-lucide-maximize class="size-3.5" /></template>
    {{ labels.setBackground }}
  </AppButton>
</template>
