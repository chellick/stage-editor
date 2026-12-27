<script setup lang="ts">
import {useObjectUrl} from '@vueuse/core'
import {computed,shallowRef,watch} from 'vue'
import {useMessages} from '@open-pencil/vue/i18n'
import {changesToPreviews,savedPreview,type Preview} from '@/app/stage/covers'
import {openLocalRecent} from '@/app/stage/session'
import type {LocalRecent} from '@/app/stage/host'
import IconButton from '@/components/ui/button/IconButton.vue'
const {file,grid}=defineProps<{file:LocalRecent;grid:boolean}>()
const emit=defineEmits<{action:[value:'star'|'unstar'|'forget'|'reveal']}>()
const t=useMessages('desk')
const card=shallowRef<Preview>()
const url=useObjectUrl(computed(()=>card.value?.image))
const date=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'})
const label=computed(()=>file.name.replace(/\.(deck|fig|pptx|jam)$/i,''))
const type=computed(()=>file.name.split('.').at(-1)?.toUpperCase())
const stamp=computed(()=>file.lastOpen?date.format(new Date(file.lastOpen)):'')
watch(()=>[file.key,changesToPreviews.value],async ([key,update],before)=>{
  if(before?.[0]===key&&!update.startsWith(key+' '))return
  const image=await savedPreview(key).catch(()=>undefined)
  if(file.key===key)card.value=image
},{immediate:true})
</script>
<template>
  <article class="group relative min-w-0 rounded-xl text-surface" :class="grid?'pb-2':'flex items-center gap-2 pe-2 hover:bg-hover'" :data-recent-key="file.key">
    <button class="flex min-w-0 gap-3 rounded-xl text-start" type="button" :class="grid?'w-full flex-col':'flex-1 items-center px-2 py-2'" data-test-id="recent-open" :aria-label="file.name" :title="file.name" @click="openLocalRecent(file.id)">
      <span class="relative flex aspect-video shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-hover text-muted transition-colors group-hover:border-accent" :class="grid?'w-full':'w-21'">
        <img v-if="url" :src="url" loading="lazy" alt="" class="h-full w-full object-contain" data-test-id="recent-cover"/>
        <icon-lucide-pen-tool v-else-if="type==='FIG'" class="size-6 opacity-40"/>
        <icon-lucide-gallery-horizontal-end v-else class="size-6 opacity-40"/>
        <span v-if="grid&&card?.count" class="absolute end-2 bottom-2 flex items-center gap-1 rounded bg-black/55 px-1.5 py-1 text-[10px] text-white" :title="t.count">
          <icon-lucide-layers class="size-3"/>{{card.count}}
        </span>
      </span>
      <span class="flex min-w-0 items-center gap-2" :class="grid?'w-full px-1 pe-9':'flex-1'">
        <icon-lucide-gallery-horizontal-end class="size-4 shrink-0 text-[#ed672f]"/>
        <span class="min-w-0">
          <strong class="block truncate text-xs font-medium">{{label}}</strong>
          <span class="mt-1 block truncate text-2xs text-muted">{{file.folder}} · {{type}}</span>
        </span>
      </span>
      <span v-if="!grid" class="ms-auto hidden truncate text-2xs text-muted md:block">{{stamp}}</span>
    </button>
    <div :class="grid?'absolute start-2 top-2 flex rounded-md bg-panel p-0.5 opacity-0 shadow transition-opacity group-focus-within:opacity-100 group-hover:opacity-100':'flex'">
      <IconButton :label="t.reveal" class="size-6" data-test-id="recent-reveal" @click="emit('action','reveal')"><icon-lucide-folder-search class="size-3.5"/></IconButton>
      <IconButton :label="t.forget" class="size-6" data-test-id="recent-forget" @click="emit('action','forget')"><icon-lucide-x class="size-3.5"/></IconButton>
    </div>
    <IconButton :label="file.starred?t.unstar:t.star" :active="file.starred" data-test-id="recent-star" class="size-7 shrink-0" :class="grid?'absolute end-0 bottom-3':''" @click="emit('action',file.starred?'unstar':'star')">
      <icon-lucide-star class="size-4" :class="file.starred?'fill-[#ffb11a] text-[#ffb11a]':'text-muted'"/>
    </IconButton>
  </article>
</template>
