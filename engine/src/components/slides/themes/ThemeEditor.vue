<script setup lang="ts">
import {PopoverTrigger,PopoverPortal,PopoverContent} from 'reka-ui'
import {computed,ref} from 'vue'
import {standardStyleName} from '@open-pencil/scene-graph/font-style'
import {useMessages} from '@open-pencil/vue/i18n'
import {hex,themeLabel,type DeckTheme,type TextPreset,type ColorPreset} from '@/app/editor/slides/themes/presets'
import FontPicker from '@/components/font-picker/SlideFontPicker.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import {usePopoverUI} from '@/components/ui/overlay/popover'
import {useInlineSide} from '@/components/ui/direction/inline-side'
import {stageAction} from '@/app/stage/session'

const {theme}=defineProps<{theme:DeckTheme}>()
const emit=defineEmits<{save:[theme:DeckTheme];copy:[];reset:[];close:[]}>()
const t=useMessages('slideTheme')
const common=useMessages('common')
const panels=useMessages('panels')
const selected=ref('')
const color=ref('')
const familyOpen=ref(false)
const families=computed(()=>new Set(theme.styles.map(s=>s.family)))
const ui=usePopoverUI({content:'w-70 overflow-hidden rounded-xl bg-panel p-0 text-2xs text-surface'})
const side=useInlineSide('start')
const field='h-7 min-w-0 w-full rounded-md border border-transparent bg-hover px-2 text-2xs focus:border-accent'
const weights=[100,200,300,400,500,600,700,800,900]
const paintNames=computed(()=>theme.paints.map(p=>p.name.toLowerCase()))
const tokenId=()=>crypto.randomUUID().slice(0,12)
function input(event:Event){
  const element=event.target
  return element instanceof HTMLInputElement||element instanceof HTMLSelectElement?element.value.trim():''
}
function name(event:Event){
  const value=input(event)
  if(value&&value!==theme.name)emit('save',{...theme,name:value})
}
function font(item:TextPreset,patch:Partial<TextPreset>){
  const value={...item,...patch}
  if(!value.name.trim()||!value.family.trim())return
  emit('save',{...theme,styles:theme.styles.map(s=>s.id===item.id?value:s)})
}
function all(family:string){
  emit('save',{...theme,styles:theme.styles.map(s=>({...s,family}))})
  familyOpen.value=false
}
function numeric(item:TextPreset,key:'line'|'size'|'tracking'|'weight',event:Event,min:number,max:number){
  const text=input(event).replace(/%$/,'').replace(',','.')
  if(key==='line'&&(!text||[panels.value.auto.toLowerCase(),'auto'].includes(text.toLowerCase()))){
    font(item,{autoLine:true})
    return
  }
  const value=Number(text)
  if(!text||!Number.isFinite(value))return
  font(item,{...(key==='line'?{autoLine:false}:{}),[key]:Math.min(max,Math.max(min,value))})
}
function editPaint(item:ColorPreset,patch:Partial<ColorPreset>){
  const value={...item,...patch}
  if(!value.name.trim()||!hex(value.hex))return
  if(value.name!==item.name&&paintNames.value.includes(value.name.toLowerCase()))return
  emit('save',{...theme,paints:theme.paints.map(p=>p.id===item.id?value:p)})
}
function alpha(item:ColorPreset,event:Event){
  const value=Number(input(event).replace(/%$/,'').replace(',','.'))
  if(Number.isFinite(value))editPaint(item,{alpha:Math.min(1,Math.max(0,value/100))})
}
function addText(){
  const item:TextPreset={...(theme.styles.find(s=>s.id==='body')??theme.styles[0]),id:tokenId(),name:t.value.typeName+' '+(theme.styles.length+1),ref:undefined}
  emit('save',{...theme,styles:[...theme.styles,item]})
  selected.value=item.id
}
function addColor(){
  const item={id:tokenId(),name:t.value.color+' '+(theme.paints.length+1),hex:'#B4B4B4'}
  emit('save',{...theme,paints:[...theme.paints,item]})
  color.value=item.id
}
function removeStyle(id:string){
  selected.value=''
  emit('save',{...theme,styles:theme.styles.filter(s=>s.id!==id)})
}
function removePaint(id:string){
  color.value=''
  emit('save',{...theme,paints:theme.paints.filter(p=>p.id!==id)})
}
function updateHex(item:ColorPreset,event:Event){
  const next=hex(input(event))
  if(next)editPaint(item,{hex:next})
  else if(event.target instanceof HTMLInputElement)event.target.value=item.hex.substring(1)
}
</script>
<template>
  <div data-test-id="theme-editor" class="flex max-h-[min(85vh,48rem)] flex-col text-2xs">
    <div class="flex h-11 shrink-0 items-center gap-1 border-b border-border px-3">
      <input :value="themeLabel(theme,t)" :aria-label="t.styleName" data-test-id="theme-name" class="h-6 min-w-0 grow rounded-sm bg-transparent px-1 text-xs font-semibold hover:bg-hover focus:bg-hover" maxlength="80" @change="name" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"/>
      <IconButton :label="t.duplicate" class="size-6" @click="emit('copy')"><icon-lucide-copy class="size-3.5"/></IconButton>
      <IconButton :label="t.reset" class="size-6" @click="emit('reset')"><icon-lucide-rotate-ccw class="size-3.5"/></IconButton>
      <IconButton :label="common.close" class="size-6" @click="emit('close')"><icon-lucide-x class="size-3.5"/></IconButton>
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <section class="border-b border-border px-2 pt-2 pb-2">
        <h3 class="flex h-7 items-center gap-1 ps-2 font-semibold">{{t.text}}
          <IconButton class="ms-auto size-6" :label="t.allText" @click="familyOpen=!familyOpen"><icon-lucide-type class="size-3.5"/></IconButton>
          <IconButton v-if="theme.styles.length<96" class="size-6" :label="t.newText" data-test-id="theme-add-text" @click="addText"><icon-lucide-plus class="size-3.5"/></IconButton>
        </h3>
        <div v-if="familyOpen" class="px-2 py-1"><FontPicker :label="t.allText" :model-value="families.size===1?theme.styles[0].family:''" :placeholder="t.allText" @select="all"/></div>
        <AppPopoverRoot v-for="item in theme.styles" :key="item.id" :open="selected===item.id"
          @update:open="state=>{selected=state?item.id:''}">
          <PopoverTrigger as-child>
            <button type="button" class="group flex h-8 w-full items-center gap-2 rounded-md px-2 hover:bg-hover data-[state=open]:bg-hover"
              :data-text-preset="item.id" :aria-label="t.editText+' · '+item.name">
              <span class="w-5 shrink-0 text-center text-sm" :style="{fontFamily:item.family,fontWeight:item.weight,fontStyle:item.italic?'italic':'normal'}">Ag</span>
              <span class="min-w-0 grow truncate text-start">{{item.name}}</span>
              <span class="max-w-[46%] truncate text-muted">{{item.family}}</span>
              <span class="w-5 text-end text-muted tabular-nums">{{Math.round(item.size)}}</span>
              <icon-lucide-settings-2 class="size-3.5 shrink-0 text-muted opacity-0 group-hover:opacity-100"/>
            </button>
          </PopoverTrigger>
          <PopoverPortal>
            <PopoverContent :side="side" :side-offset="12" align="start" :align-offset="-40" :aria-label="t.editText" :class="ui.content">
              <div class="flex h-11 items-center gap-2 border-b border-border px-4 font-semibold">
                {{t.editText}}
                <IconButton v-if="theme.styles.length>1" :label="t.removeText" class="ms-auto size-6" @click="removeStyle(item.id)"><icon-lucide-trash-2 class="size-3.5"/></IconButton>
                <IconButton :label="common.close" class="size-6" @click="selected=''"><icon-lucide-x class="size-3.5"/></IconButton>
              </div>
              <div class="flex flex-col gap-3 p-4">
                <label class="flex flex-col gap-1 text-muted">{{t.name}}<input :class="field" class="text-surface" :value="item.name" maxlength="72" data-test-id="preset-name" @change="font(item,{name:input($event)})"/></label>
                <div class="flex items-center gap-2"><FontPicker :model-value="item.family" :label="t.family" class="min-w-0 flex-1" @select="family=>font(item,{family})"/>
                  <IconButton :label="t.family" class="size-6" @click="stageAction('fonts')"><icon-lucide-settings class="size-3.5"/></IconButton>
                </div>
                <div class="flex items-end gap-2">
                  <label class="flex min-w-0 flex-1 flex-col gap-1 text-muted">{{t.weight}}
                    <select class="text-surface" :class="field" :value="item.weight" data-test-id="preset-weight" @change="numeric(item,'weight',$event,1,1000)">
                      <option v-for="weight in weights" :key="weight" :value="weight">{{standardStyleName(weight)}}</option>
                    </select>
                  </label>
                  <label class="flex w-16 flex-col gap-1 truncate text-muted">{{t.size}}<input :class="field" class="text-surface" type="number" min="1" max="2048" :value="item.size" data-test-id="preset-size" @change="numeric(item,'size',$event,1,2048)"/></label>
                  <IconButton toggle :active="item.italic" :label="t.italic" class="size-7" @click="font(item,{italic:!item.italic})"><icon-lucide-italic class="size-3.5"/></IconButton>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <label class="flex flex-col gap-1 text-muted">{{t.line}}<input :class="field" class="text-surface" :value="item.autoLine?panels.auto:Number(item.line.toFixed(2))+'%'" @change="numeric(item,'line',$event,25,600)"/></label>
                  <label class="flex flex-col gap-1 text-muted">{{t.tracking}}<input :class="field" class="text-surface" :value="Number(item.tracking.toFixed(2))+'%'" @change="numeric(item,'tracking',$event,-100,300)"/></label>
                </div>
                <div class="flex min-h-20 items-center justify-center truncate rounded-lg bg-hover text-3xl" :style="{fontFamily:item.family,fontWeight:item.weight,fontStyle:item.italic?'italic':'normal',letterSpacing:(item.tracking/100)+'em'}">Aa Бб 12</div>
              </div>
            </PopoverContent>
          </PopoverPortal>
        </AppPopoverRoot>
      </section>
      <section class="p-3">
        <h3 class="mb-1.5 flex h-7 items-center justify-between ps-1 font-semibold">{{t.colors}}<IconButton v-if="theme.paints.length<96" :label="t.newPaint" class="size-6" data-test-id="theme-add-color" @click="addColor"><icon-lucide-plus class="size-3.5"/></IconButton></h3>
        <div class="grid grid-cols-7 justify-items-center gap-y-1">
          <AppPopoverRoot v-for="item in theme.paints" :key="item.id" :open="item.id===color" @update:open="state=>{color=state?item.id:''}">
            <PopoverTrigger as-child>
              <button type="button" :data-preset-color="item.id" :aria-label="item.name" :title="item.name+' · '+item.hex" class="flex size-8 items-center justify-center rounded-md hover:bg-hover data-[state=open]:ring-1 data-[state=open]:ring-accent">
                <span class="size-6 rounded-[0.3rem] border border-black/10" :style="{backgroundColor:item.hex,opacity:item.alpha??1}"/>
              </button>
            </PopoverTrigger>
            <PopoverPortal>
              <PopoverContent :aria-label="t.editPaint" :side="side" :side-offset="8" :class="ui.content">
                <div class="flex h-10 items-center justify-between border-b border-border px-4 font-semibold">{{t.editPaint}}
                  <IconButton :label="common.close" class="size-6" @click="color=''"><icon-lucide-x class="size-3.5"/></IconButton>
                </div>
                <div class="flex flex-col gap-2 p-4">
                  <input :value="item.name" :aria-label="t.name" maxlength="72" :class="field" @change="editPaint(item,{name:input($event)})"/>
                  <div class="flex items-center gap-2">
                    <input type="color" class="size-7 shrink-0 cursor-pointer" :aria-label="t.color" :value="item.hex" @change="updateHex(item,$event)"/>
                    <input :value="item.hex.slice(1)" aria-label="HEX" maxlength="7" :class="field" data-test-id="preset-hex" @change="updateHex(item,$event)"/>
                    <input :value="Math.round((item.alpha??1)*100)+'%'" :aria-label="t.opacity" :class="field" class="max-w-14" @change="alpha(item,$event)"/>
                    <IconButton v-if="theme.paints.length>4&&!['ink','paper','accent','subtle'].includes(item.id)" :label="t.removePaint" class="size-6" @click="removePaint(item.id)"><icon-lucide-trash-2 class="size-3.5"/></IconButton>
                  </div>
                </div>
              </PopoverContent>
            </PopoverPortal>
          </AppPopoverRoot>
        </div>
      </section>
    </div>
    <div class="shrink-0 border-t border-border px-4 py-2 leading-4 text-muted">{{t.linked}}</div>
  </div>
</template>
