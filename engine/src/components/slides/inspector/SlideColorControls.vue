<script setup lang="ts">
import {useLocalStorage} from '@vueuse/core'
import {computed,ref,watch} from 'vue'
import {colorToRgba255,colorToSRGBHex,convertColor,tryParseColor} from '@open-pencil/scene-graph/color'
import type {Color} from '@open-pencil/scene-graph/primitives'
import {useMessages} from '@open-pencil/vue/i18n'
import {useEditorStore} from '@/app/editor/active-store'
import {provideColorPickerPanel} from '@/components/color-picker-panel/context'
import ChannelFields from '@/components/color-picker-panel/ChannelFields.vue'
import ColorAreaControl from '@/components/color-picker-panel/ColorAreaControl.vue'
import HueAlphaSliders from '@/components/color-picker-panel/HueAlphaSliders.vue'

const model=defineModel<Color>({required:true})
const t=useMessages('slidePopups')
const store=useEditorStore()
const field='h-6 min-w-0 flex-1 truncate rounded bg-hover px-1.5 tabular-nums focus:ring-1 focus:ring-accent'
const mode=useLocalStorage('stage:color-format','hex')
const invalid=ref(false)
const profile=()=>store.graph.documentColorSpace
const rgb=computed(()=>colorToRgba255(convertColor(model.value,profile(),'srgb','map')))
const code=computed(()=>{
  const {r,g,b,a}=rgb.value
  return mode.value==='hex'?colorToSRGBHex(model.value,profile()).slice(1).toUpperCase():
    'rgba('+[r,g,b,Number(a.toFixed(3))].join(', ')+')'
})
const percent=computed(()=>String(Math.round(model.value.a*1000)/10)+'%')
const formats=['hex','rgb','css','hsl','hsb']
const context=provideColorPickerPanel({
  get color(){return model.value},eyedropper:true
},(_,color)=>{invalid.value=false;model.value=color})
watch(mode,()=>{
  invalid.value=false
  if(!formats.includes(mode.value)){mode.value='hex';return}
  if(mode.value!=='hex'&&mode.value!=='css')context.setFieldFormat(mode.value)
},{immediate:true})
function input(event:Event){
  const el=event.target
  if(!(el instanceof HTMLInputElement))return
  const raw=el.value.trim()
  const digits=raw.replace(/^#/u,'')
  const compact=/^(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/iu.test(digits)
  const next=tryParseColor(compact?'#'+digits:raw,'srgb')
  invalid.value=!next
  if(!next){el.value=code.value;return}
  if(compact&&(digits.length===3||digits.length===6))next.a=model.value.a
  model.value=convertColor(next,'srgb',profile(),'map')
  el.value=code.value
}
function alpha(event:Event){
  const el=event.target
  if(!(el instanceof HTMLInputElement))return
  const raw=el.value.replace(/%$/u,'').replace(',','.').trim()
  const value=Number(raw)
  if(raw&&Number.isFinite(value))context.updateRGBAAlpha(Math.max(0,Math.min(1,value/100)))
  el.value=percent.value
}
function blur(event:KeyboardEvent){
  if(event.target instanceof HTMLInputElement)event.target.blur()
}
</script>
<template>
  <div class="flex flex-col gap-3" dir="ltr" @keydown.enter.stop="blur">
    <ColorAreaControl/>
    <HueAlphaSliders/>
    <div class="flex h-6 items-center gap-1">
      <select v-model="mode" data-test-id="paint-format" :aria-label="t.format" class="h-6 w-[3.55rem] rounded bg-hover px-1 font-medium">
        <option v-for="name in formats" :key="name" :value="name">{{name==='hex'?'Hex':name.toUpperCase()}}</option>
      </select>
      <template v-if="mode==='hex'||mode==='css'">
        <input :key="mode" :class="field" :aria-label="t.role" :aria-invalid="invalid" :value="code" maxlength="160" data-test-id="paint-code" @change="input"/>
        <input v-if="mode==='hex'" class="h-6 w-11 rounded bg-hover text-center tabular-nums focus:ring-1 focus:ring-accent" :value="percent"
          :aria-label="t.alpha" data-test-id="paint-opacity" @change="alpha"/>
      </template>
      <ChannelFields v-else class="flex-1"/>
    </div>
    <p v-if="invalid" role="alert" class="text-3xs text-error">{{t.invalid}}</p>
  </div>
</template>
