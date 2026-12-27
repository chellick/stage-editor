<script setup lang="ts">
import { computed, defineAsyncComponent, onDeactivated, onScopeDispose, watch } from 'vue'

import { useEditorStore } from '@/app/editor/active-store'
import { vectorRequest } from '@/app/editor/slides/vector/dialog'

const { tabId } = defineProps<{ tabId: string }>()
const store = useEditorStore()
const VectorDialog = defineAsyncComponent(() => import('./VectorDialog.vue'))
const current = computed(() =>
  vectorRequest.value?.tabId === tabId ? vectorRequest.value : undefined
)
function close() {
  if (current.value) vectorRequest.value = undefined
}
watch(
  () => store.state.sceneVersion,
  () => {
    if (current.value && current.value.graph !== store.graph) close()
  }
)
onDeactivated(close)
onScopeDispose(close)
</script>
<template>
  <VectorDialog v-if="current" :mode="current.mode" @close="close" />
</template>
