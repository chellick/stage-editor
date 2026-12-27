<script setup lang="ts">
import {useFileDialog} from '@vueuse/core'
import type {SceneNode} from '@open-pencil/scene-graph'
import {useMessages} from '@open-pencil/vue/i18n'
import {useEditorStore} from '@/app/editor/active-store'
import {BACKGROUND_MEDIA_ACCEPT} from '@/app/editor/slides/media/files'
import {replaceSlideMedia} from '@/app/editor/slides/media/actions'
import {readPart} from '@/app/editor/slides/themes'
import {stageError} from '@/app/stage/session'
const {node}=defineProps<{node:SceneNode}>()
const store=useEditorStore()
const t=useMessages('gallery')
const dialog=useFileDialog({accept:BACKGROUND_MEDIA_ACCEPT,multiple:false,reset:true})
dialog.onChange(async files=>{
  const file=files?.item(0)
  if(!file)return
  try{await replaceSlideMedia(store,node.id,file)}catch(error){stageError(error)}
})
</script>
<template>
  <div v-if="readPart(node)?.placeholder&&!node.fills.some(f=>f.type==='IMAGE'||f.type==='VIDEO')" class="border-b border-border p-3">
    <button class="flex h-8 w-full items-center justify-center gap-2 rounded-md bg-hover text-2xs hover:bg-active" type="button" data-test-id="media-slot" @click="dialog.open()">
      <icon-lucide-image-plus class="size-4"/>{{t.placeholder}}
    </button>
  </div>
</template>
