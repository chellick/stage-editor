<script setup lang="ts">
import {useLocalStorage} from '@vueuse/core'
import {computed, defineAsyncComponent,onMounted,ref} from 'vue'
import { useMessages } from '@open-pencil/vue/i18n'
import {openSettingsDialog} from '@/app/settings/dialog'
import {openFileDialog} from '@/app/shell/menu/files'
import {removePreview} from '@/app/stage/covers'
import {showEditors} from '@/app/stage/editing'
import {stageHost,type LocalRecent} from '@/app/stage/host'
import {stageAction,stageError} from '@/app/stage/session'
import { createDocumentTab } from '@/app/tabs'
import { recoverable } from '@/app/tabs/recovery'
import RecoverySection from '@/components/home/recovery/RecoverySection.vue'
import RecentCard from './RecentCard.vue'
import IconButton from '@/components/ui/button/IconButton.vue'

const VersionHistory=defineAsyncComponent(()=>import('./VersionHistory.vue'))
const historyOpen=ref(false)
const slides=useMessages('slides')
const menu=useMessages('menu')
const lan=useMessages('lanEditing')
const stage=useMessages('stage')
const settings=useMessages('settings')
const t=useMessages('desk')
const common=useMessages('common')
const guide=useMessages('guide')
const filter=ref<'recents'|'starred'>('recents')
const grid=useLocalStorage('stage:recent-grid',true)
const sort=useLocalStorage<'recent'|'name'|'folder'>('stage:recent-sort','recent')
const recent=ref<LocalRecent[]>([])
const query=ref('')
const matches=computed(()=>{
  const text=query.value.toLocaleLowerCase().trim()
  const items=recent.value.filter(file=>(filter.value==='recents'||file.starred)&&
    (!text||(file.name+' '+file.folder).toLocaleLowerCase().includes(text)))
  if(sort.value==='name')items.sort((a,b)=>a.name.localeCompare(b.name))
  if(sort.value==='folder')items.sort((a,b)=>a.folder.localeCompare(b.folder)||a.name.localeCompare(b.name))
  return items
})
async function change(file:LocalRecent,command:'star'|'unstar'|'forget'|'reveal'){
  if(!stageHost)return
  try{
    await stageHost.recentAction(file.id,command)
    if(command==='forget'){
      recent.value=recent.value.filter(item=>item!==file)
      await removePreview(file.key)
    }else if(command!=='reveal')file.starred=command==='star'
  }catch(error){stageError(error)}
}
onMounted(async()=>{
  try { recent.value = await stageHost?.recent() ?? [] }
  catch (error){stageError(error)}
})
</script>
<template>
  <main class="flex min-h-0 flex-1 overflow-y-auto bg-panel text-surface">
    <nav class="sticky top-0 flex w-57 shrink-0 flex-col gap-1 border-e border-border p-3 text-xs">
      <div class="mb-4 flex h-9 items-center gap-2 px-2">
        <icon-lucide-gallery-horizontal-end class="size-5 text-[#f26015]" />
        <strong class="text-sm">Stage</strong>
        <IconButton :label="settings.title" class="ms-auto" @click="openSettingsDialog()"><icon-lucide-settings-2 class="size-4"/></IconButton>
      </div>
      <button type="button" class="flex h-8 items-center gap-2 rounded-md px-2 hover:bg-hover aria-pressed:bg-hover aria-pressed:font-medium" :aria-pressed="filter==='recents'" data-test-id="home-recent" @click="filter='recents';query=''"><icon-lucide-clock-3 class="size-4"/>{{stage.recents}}</button>
      <button type="button" class="flex h-8 items-center gap-2 rounded-md px-2 hover:bg-hover aria-pressed:bg-hover aria-pressed:font-medium" :aria-pressed="filter==='starred'" data-test-id="home-starred" @click="filter='starred';query=''"><icon-lucide-star class="size-4"/>{{t.starred}}</button>
      <div class="my-1 border-t border-border"/>
      <button class="flex h-8 items-center gap-2 rounded-md px-2 hover:bg-hover" type="button" @click="openFileDialog()"><icon-lucide-folder-open class="size-4"/>{{menu.open}}</button>
      <button class="flex h-8 items-center gap-2 rounded-md px-2 hover:bg-hover" type="button" @click="stageAction('fonts')"><icon-lucide-type class="size-4"/>{{stage.fonts}}</button>
      <button class="flex h-8 items-center gap-2 rounded-md px-2 hover:bg-hover" type="button" data-test-id="home-versions" @click="historyOpen=true"><icon-lucide-history class="size-4"/>{{menu.showVersionHistory}}</button>
      <button v-if="stageHost" class="flex h-8 items-center gap-2 rounded-md px-2 hover:bg-hover" type="button" data-test-id="home-join" @click="showEditors('join')"><icon-lucide-users class="size-4"/>{{lan.join}}</button>
      <button class="flex h-8 items-center gap-2 rounded-md px-2 hover:bg-hover" type="button" data-test-id="home-guide" @click="stageAction('guide')"><icon-lucide-book-open class="size-4"/>{{guide.heading}}</button>
      <p class="mt-auto flex items-center gap-2 px-2 pb-2 text-2xs text-muted"><icon-lucide-hard-drive class="size-4" />{{stage.onMac}}</p>
    </nav>
    <div class="mx-auto flex w-full max-w-[70rem] min-w-0 flex-col gap-6 p-8">
      <header class="flex items-center justify-between gap-6">
        <h1 class="text-xl font-semibold">{{stage.files}}</h1>
        <button class="flex h-8 items-center gap-2 rounded-md bg-[#e75916] px-3 text-xs font-medium text-white hover:bg-[#cc480b]" type="button" @click="createDocumentTab('slides')"><icon-lucide-plus class="size-4"/>{{slides.newPresentation}}</button>
      </header>
      <section v-show="filter==='recents'" class="grid shrink-0 grid-cols-3 gap-4 text-start">
        <button class="flex aspect-[2.65] flex-col items-center justify-center gap-3 rounded-xl border border-border bg-hover/50 text-muted hover:bg-hover" type="button" @click="createDocumentTab('slides')"><icon-lucide-plus class="size-8" /><span class="text-xs font-medium">{{t.blank}}</span></button>
        <button class="flex aspect-[2.65] flex-col items-center justify-center gap-3 rounded-xl border border-border bg-hover/50 text-xs font-medium hover:bg-hover" type="button" data-test-id="stage-home-design" @click="createDocumentTab('design')"><icon-lucide-pen-tool class="size-7 text-[#428bf4]" />{{stage.newDesign}}</button>
        <button class="relative flex aspect-[2.65] flex-col overflow-hidden rounded-xl bg-[#171526] p-5 text-start text-[#eee9da] hover:brightness-110" type="button" data-test-id="stage-example" @click="stageAction('example')">
          <img alt="" class="pointer-events-none absolute inset-0 size-full object-cover" src="/orbit-cover.jpg"/>
          <strong class="relative text-4xl tracking-tighter">Orbit</strong>
          <span class="relative mt-auto flex items-center gap-2 text-xs"><icon-lucide-play class="size-3.5"/>{{stage.openExample}}</span>
        </button>
      </section>
      <RecoverySection v-if="filter==='recents'" view="grid" :snapshots="recoverable" />
      <div class="flex flex-col gap-4 pb-10">
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="me-auto text-sm font-semibold">{{filter==='recents'?stage.recents:t.starred}}</h2>
          <div class="flex h-8 min-w-0 items-center gap-2 rounded-md bg-hover px-2">
            <icon-lucide-search class="size-3.5 shrink-0 text-muted" />
            <input v-model="query" data-test-id="home-search" :aria-label="t.search" :placeholder="common.search" class="w-36 min-w-0 bg-transparent text-2xs" type="search"/>
          </div>
          <select v-model="sort" class="h-8 max-w-36 rounded-md bg-hover px-2 text-2xs" :aria-label="t.recent" data-test-id="home-sort">
            <option v-for="key in (['recent','name','folder'] as const)" :key="key" :value="key">{{t[key]}}</option>
          </select>
          <div class="flex">
            <IconButton :active="grid" :label="t.grid" class="size-8" data-test-id="home-grid" @click="grid=true"><icon-lucide-layout-grid class="size-4"/></IconButton>
            <IconButton :active="!grid" :label="t.list" class="size-8" data-test-id="home-list" @click="grid=false"><icon-lucide-list class="size-4"/></IconButton>
          </div>
        </div>
        <div v-if="matches.length" :class="grid?'grid grid-cols-[repeat(auto-fill,minmax(min(13.5rem,100%),1fr))] gap-5':'flex flex-col gap-1'">
          <RecentCard v-for="file in matches" :key="file.id" :file="file" :grid="grid" @action="change(file,$event)"/>
        </div>
        <p v-else class="py-12 text-center text-xs text-muted" data-test-id="home-empty">{{query?t.nothing:filter==='starred'?t.starEmpty:t.recentEmpty}}</p>
      </div>
    </div>
    <VersionHistory v-if="historyOpen" @close="historyOpen=false"/>
  </main>
</template>
