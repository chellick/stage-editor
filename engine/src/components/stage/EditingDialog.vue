<script setup lang="ts">
import {computed,ref,watch} from 'vue'
import {useMessages} from '@open-pencil/vue/i18n'
import {errorMessage} from '@open-pencil/std/errors'
import {useCollabIdentity} from '@/app/collab/identity'
import {useCollab} from '@/app/collab/use'
import type {AudienceNetwork} from '@/app/editor/slides/audience/types'
import {activeEditing,beginEditing,editingDialog,editingPeople,stopEditing} from '@/app/stage/editing'
import {stageHost} from '@/app/stage/host'
import {activeTab} from '@/app/tabs'
import {AppDialog} from '@/components/ui/dialog'

const t=useMessages('lanEditing')
const me=useCollabIdentity()
const collab=useCollab()
const name=ref(me.name.value)
const networks=ref<AudienceNetwork[]>([])
const address=ref('')
const value=ref('')
const error=ref('')
const pending=ref(false)
const loaded=ref(false)
const copied=ref(false)
const mode=editingDialog
const session=computed(()=>activeEditing.value?.session)
const shown=computed({
  get:()=>!!mode.value,
  set:value=>{if(!value&&!pending.value)mode.value=undefined}
})
const disabled=computed(()=>pending.value||!(mode.value==='host'?address.value:value.value.trim()))
const input='h-9 w-full min-w-0 rounded-lg border border-border bg-hover/60 px-3 text-xs text-surface focus:border-accent'
const primary='flex h-8 items-center justify-center gap-2 rounded-md bg-[#ff5c16] px-4 text-2xs font-medium text-white hover:bg-[#e65211] disabled:opacity-40'
watch(mode,async view=>{
  error.value=''
  if(view!=='host')return
  loaded.value=false
  try{
    networks.value=await stageHost?.editNetworks()??[]
    address.value=networks.value[0]?.address??''
  }catch{error.value=t.value.offline}
  finally{loaded.value=true}
},{immediate:true})
watch(activeEditing,next=>{if(!next&&mode.value==='people')mode.value=undefined})
function rename(){
  me.setName(name.value.slice(0,64))
  name.value=me.name.value
}
async function submit(){
  if(disabled.value||!mode.value||mode.value==='people')return
  const role=mode.value
  pending.value=true
  error.value=''
  rename()
  try{
    await beginEditing(role,role==='host'?address.value:value.value,activeTab.value?.store)
    mode.value=role==='host'?'people':undefined
    value.value=''
  }catch(cause){error.value=errorMessage(cause)}
  finally{pending.value=false}
}
async function copy(){
  const link=session.value?.link
  if(!link)return
  try{await navigator.clipboard.writeText(link);copied.value=true}
  catch{copied.value=false}
}
function toggleFollow(id:number){
  collab.followPeer(collab.followingPeer.value===id?null:id)
  mode.value=undefined
}
</script>
<template>
  <AppDialog v-model:open="shown" :heading="t.title" :description="t.hint" :show-close="!pending"
    :ui="{body:'flex max-h-[68vh] flex-col gap-4 overflow-auto p-5 text-xs text-surface'}">
    <div v-if="mode!=='people'&&!activeEditing&&activeTab?.store?.state.documentKind==='slides'" class="flex shrink-0 rounded-lg bg-hover p-1 text-2xs">
      <button v-for="tab in (['host','join'] as const)" :key="tab" type="button" class="h-7 flex-1 rounded-md aria-pressed:bg-panel aria-pressed:font-medium aria-pressed:shadow-sm" :disabled="pending" :aria-pressed="mode===tab" :data-edit-tab="tab" @click="mode=tab">{{t[tab]}}</button>
    </div>
    <label class="flex flex-col gap-1.5 text-2xs font-medium">{{t.name}}
      <input v-model="name" :class="input" maxlength="64" data-test-id="editing-name" :disabled="pending" @change="rename" @keydown.enter.prevent="rename"/>
    </label>
    <template v-if="mode==='host'">
      <label v-if="networks.length" class="flex flex-col gap-1.5 text-2xs font-medium">{{t.network}}
        <select v-model="address" :class="input" data-test-id="editing-network" :disabled="pending">
          <option v-for="entry in networks" :key="entry.address" :value="entry.address">{{entry.name}} · {{entry.address}}</option>
        </select>
      </label>
      <p v-else-if="loaded" class="text-2xs text-muted">{{t.offline}}</p>
      <p class="rounded-lg bg-hover p-3 text-2xs leading-4 text-muted">{{t.warning}}</p>
    </template>
    <template v-else-if="mode==='join'">
      <label class="flex flex-col gap-1.5 text-2xs font-medium">{{t.code}}
        <textarea v-model="value" class="h-19 resize-none rounded-lg border border-border bg-hover/60 p-2 font-mono font-normal leading-4 break-all text-surface focus:border-accent" data-test-id="editing-invite" :placeholder="t.placeholder" spellcheck="false" dir="ltr" :disabled="pending" @keydown.enter.prevent="submit"/>
      </label>
      <p class="text-2xs leading-4 text-muted">{{t.guestHint}}</p>
    </template>
    <template v-else-if="session">
      <div v-if="session.link" class="flex flex-col gap-2">
        <label class="flex flex-col gap-1.5 text-2xs font-medium">{{t.code}}
          <input readonly :value="session.link" type="text" spellcheck="false" :class="input" data-test-id="editing-code" dir="ltr" @focus="($event.target as HTMLInputElement).select()"/>
        </label>
        <p class="text-2xs leading-4 text-muted">{{t.copyHint}}</p>
        <button type="button" :class="primary" data-test-id="editing-copy" @click="copy">
          <icon-lucide-check v-if="copied" class="size-4"/><icon-lucide-copy v-else class="size-3.5"/>{{copied?t.copied:t.copy}}
        </button>
      </div>
      <div class="flex flex-col gap-2 border-t border-border pt-3">
        <h3 class="font-medium">{{t.people}} · {{editingPeople.length+1}}</h3>
        <div v-for="peer in editingPeople" :key="peer.clientId" class="flex min-h-8 items-center gap-2 text-2xs" :data-edit-peer="peer.clientId">
          <span class="flex size-6 shrink-0 items-center justify-center rounded-full font-semibold text-white" :style="{backgroundColor:'rgb('+[peer.color.r,peer.color.g,peer.color.b].map(n=>Math.round(n*255)).join(',')+')'}">{{peer.name.slice(0,1).toUpperCase()}}</span>
          <span class="truncate">{{peer.name}}</span>
          <button type="button" class="ms-auto flex h-7 items-center gap-1 rounded-md border border-border px-2 hover:bg-hover" @click="toggleFollow(peer.clientId)"><icon-lucide-crosshair class="size-3"/>{{collab.followingPeer.value===peer.clientId?t.unfollow:t.follow}}</button>
        </div>
        <p v-if="!editingPeople.length" class="text-2xs text-muted">{{t.empty}}</p>
      </div>
    </template>
    <p v-if="error" role="alert" data-test-id="editing-error" class="text-2xs text-[#d54827]">{{error}}</p>
    <template #footer>
      <button v-if="mode==='people'" type="button" class="h-8 rounded-md border border-border px-3 text-2xs font-medium text-[#d54827] hover:bg-hover" data-test-id="editing-stop" @click="stopEditing">{{session?.role==='host'?t.off:t.leave}}</button>
      <button v-else type="button" :class="primary" :disabled="disabled" data-test-id="editing-start" @click="submit">
        <icon-lucide-loader-circle v-if="pending" class="size-4 animate-spin"/>{{pending?t.loading:mode==='host'?t.start:t.connect}}
      </button>
    </template>
  </AppDialog>
</template>
