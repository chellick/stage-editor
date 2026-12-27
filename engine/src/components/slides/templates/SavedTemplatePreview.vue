<script setup lang="ts">
import {useObjectUrl} from '@vueuse/core'
const {image}=defineProps<{image:Blob|null}>()
const url=useObjectUrl(()=>image??undefined)
</script>
<template>
  <span class="grid aspect-video w-full place-items-center overflow-hidden rounded-md border border-border bg-hover group-hover:ring-2 group-hover:ring-[#ff5c16]">
    <img v-if="url" :src="url" draggable="false" alt="" class="size-full object-contain"/>
    <icon-lucide-panels-top-left v-else class="size-4 text-muted"/>
  </span>
</template>
