<script setup lang="ts">
import {computed,ref} from 'vue'
import {useMessages} from '@open-pencil/vue/i18n'
import {planDesign} from '@/app/editor/slides/outline/design'
import {textTooLong} from '@/app/editor/slides/outline/content'
import {layouts,type PlanSlide} from '@/app/editor/slides/outline/parse'
import type {DeckTheme} from '@/app/editor/slides/themes/presets'
import SlidePreview from '@/components/slides/templates/SlidePreview.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
const item=defineModel<PlanSlide>({required:true})
const {index,total,theme}=defineProps<{index:number;total:number;theme:DeckTheme}>()
const emit=defineEmits<{move:[step:number];duplicate:[];remove:[];split:[];drag:[e:DragEvent]}>()
const t=useMessages('outline')
const commands=useMessages('commands')
const notes=ref(!!item.value.notes)
const preview=computed(()=>planDesign(item.value,index,total,theme))
const options=computed(()=>layouts.map(value=>({value,label:t.value[value]})))
const field='w-full resize-none rounded-md border border-transparent bg-transparent px-1.5 py-1 text-surface [field-sizing:content] hover:border-border focus:border-accent focus:outline-none'
</script>
<template>
  <article class="group flex items-start gap-3 rounded-lg border border-border bg-panel p-3 shadow-xs" :data-plan-index="index">
    <div class="w-[30%] min-w-[6.25rem] max-w-44 shrink-0">
      <div class="mb-2 flex h-5 items-center gap-1">
        <button type="button" class="inline-flex cursor-grab items-center gap-1 text-muted" draggable="true" :aria-label="t.layout" @dragstart="emit('drag',$event)">
          <icon-lucide-grip-vertical class="size-3.5"/><span class="text-2xs tabular-nums">{{index+1}}</span>
        </button>
        <div class="ms-auto flex items-center">
          <IconButton class="size-5" :disabled="index===0" :label="t.moveUp" data-test-id="plan-up" @click="emit('move',-1)"><icon-lucide-chevron-up class="size-3.5"/></IconButton>
          <IconButton class="size-5" :disabled="index+1===total" :label="t.moveDown" data-test-id="plan-down" @click="emit('move',1)"><icon-lucide-chevron-down class="size-3.5"/></IconButton>
        </div>
      </div>
      <SlidePreview :theme="theme" :design="preview"/>
      <div class="mt-2"><AppSelect v-model="item.layout" :options="options" :label="t.layout" :ui="{trigger:'w-full'}"/></div>
    </div>
    <div class="min-w-0 flex-1">
      <div class="flex items-start">
        <textarea v-model="item.title" :class="[field,'min-h-7 min-w-0 flex-1 text-[13px] leading-5 font-semibold']" rows="1" :placeholder="t.title" :aria-label="t.title" data-test-id="plan-title"/>
        <IconButton :label="commands.duplicate" class="mt-0.5 size-6 shrink-0 text-muted" data-test-id="plan-copy" @click="emit('duplicate')"><icon-lucide-copy class="size-3.5"/></IconButton>
        <IconButton :label="commands.delete" class="mt-0.5 size-6 shrink-0 text-muted" data-test-id="plan-remove" @click="emit('remove')"><icon-lucide-trash-2 class="size-3.5"/></IconButton>
      </div>
      <textarea v-model="item.body" rows="2" :class="[field,'min-h-11 text-xs leading-[1.55]']" :placeholder="t.bullet" :aria-label="t.bullet" data-test-id="plan-body"/>
      <button type="button" class="mt-1 flex h-5 items-center gap-1 px-1.5 text-2xs text-muted hover:text-surface" :aria-expanded="notes" data-test-id="plan-note-button" @click="notes=!notes">
        <icon-lucide-notebook-text class="size-3.5"/>{{t.notesLabel}}<icon-lucide-chevron-down class="size-3" :class="{'rotate-180':notes}"/>
        <span v-if="!notes&&item.notes.trim()" class="size-1 rounded-full bg-accent"/>
      </button>
      <textarea v-if="notes" v-model="item.notes" :class="[field,'mt-1 min-h-8 bg-hover text-2xs leading-4 text-muted']" rows="1" :placeholder="t.notesLabel" :aria-label="t.notesLabel" data-test-id="plan-notes"/>
      <button v-if="textTooLong(item)" type="button" class="mt-1 flex items-center gap-1 px-1.5 text-xs text-accent" @click="emit('split')"><icon-lucide-split class="size-3"/>{{t.splitSlide}}</button>
    </div>
  </article>
</template>
