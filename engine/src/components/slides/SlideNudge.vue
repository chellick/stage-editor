<script setup lang="ts">
import {useMessages} from '@open-pencil/vue/i18n'
import {nudgeAmount,setNudge} from '@/app/editor/slides/commands/nudge'
import {AppDialog} from '@/components/ui/dialog'

const open=defineModel<boolean>('open',{default:true})
const t=useMessages('slideCommands')
function change(event:Event,large:boolean){
 const el=event.target
 if(el instanceof HTMLInputElement)el.value=String(setNudge(large,el.value))
}
function commit(event:KeyboardEvent){
 if(event.target instanceof HTMLInputElement)event.target.blur()
 open.value=false
}
</script>
<template>
  <AppDialog v-model:open="open" :heading="t.nudgeHeading" size="sm"
    :ui="{content:'w-[15.5rem]',body:'flex flex-col gap-2 px-4 py-3 text-2xs',header:'h-10 items-center py-0 pe-2',title:'text-2xs font-semibold'}">
    <label v-for="(label,i) in [t.smallNudge,t.largeNudge]" :key="i" class="grid h-6 grid-cols-[auto_1fr] items-center gap-2">
      <span class="w-19 truncate">{{label}}</span>
      <span class="flex h-6 items-center gap-2 rounded-md bg-hover px-2 focus-within:ring-1 focus-within:ring-accent">
        <icon-lucide-arrow-right v-if="!i" class="size-3 text-muted"/><icon-lucide-chevrons-right v-else class="size-3 text-muted"/>
        <input :value="nudgeAmount(i===1)" inputmode="decimal" :aria-label="label" :data-test-id="i?'nudge-big':'nudge-small'"
          class="h-full min-w-0 flex-1 outline-none" @change="change($event,i===1)" @keydown.enter.prevent.stop="commit"/>
      </span>
    </label>
  </AppDialog>
</template>
