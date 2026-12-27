<script setup lang="ts">
import {clamp} from 'es-toolkit/math'
const {label,field,value,min=0,max=100,step=1,disabled=false}=defineProps<{
 label:string;field:string;value:number;min?:number;max?:number;step?:number;disabled?:boolean
}>()
const emit=defineEmits<{adjust:[value:number,key?:string]}>()
let key:string|undefined
function start(){key=crypto.randomUUID()}
function normalize(n:number){return clamp(Math.round(n/step)*step,min,max)}
function valueOf(e:Event,drag=false){
  if(!(e.target instanceof HTMLInputElement)||disabled)return
  const n=Number(e.target.value.replace(/%/g,'').trim())
  if(Number.isFinite(n))emit('adjust',normalize(n),drag?key:undefined)
  if(!drag)e.target.value=String(Number.isFinite(n)?normalize(n):Math.round(value))+'%'
}
function change(e:KeyboardEvent){
  if(!(e.target instanceof HTMLInputElement))return
  if(e.key==='Enter'){e.preventDefault();e.target.blur();return}
  if(e.key!=='ArrowUp'&&e.key!=='ArrowDown')return
  e.preventDefault()
  const v=normalize(value+step*(e.shiftKey?10:1)*(e.key==='ArrowUp'?1:-1))
  e.target.value=v+'%'
  emit('adjust',v)
}
</script>

<template>
  <div class="flex h-6 items-center gap-2" dir="ltr">
    <input type="range" class="h-5 min-w-0 grow cursor-pointer accent-[#0d99ff] disabled:cursor-not-allowed" :disabled="disabled"
      :min="min" :max="max" :step="step" :data-level="field" :aria-label="label" :value="value"
      @pointerdown="start" @pointerup="key=undefined" @pointercancel="key=undefined" @input="valueOf($event,true)"/>
    <input class="h-6 w-16 shrink-0 rounded-md bg-hover px-2 text-2xs tabular-nums text-surface focus:ring-1 focus:ring-[#0d99ff] focus:outline-none"
      :aria-label="label" :data-level-number="field" :value="Math.round(value)+'%'" :disabled="disabled" inputmode="decimal"
      @focus="($event.target as HTMLInputElement).select()" @change="valueOf" @keydown.stop="change"/>
  </div>
</template>
