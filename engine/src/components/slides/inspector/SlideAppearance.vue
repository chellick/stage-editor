<script setup lang="ts">
import {computed,ref} from 'vue'
import {PopoverTrigger,PopoverPortal,PopoverContent} from 'reka-ui'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import {usePopoverUI} from '@/components/ui/overlay/popover'
import {applyShade,scaleShade,borderWidths,dashPattern,identifyBorder,identifyShade,shadeStrength,type Shade,type Border} from '@/app/editor/slides/themes/layer-style'
import type {SceneNode,Stroke} from '@open-pencil/scene-graph'
import {colorToFill,colorToSRGBHex} from '@open-pencil/scene-graph/color'
import {useMessages} from '@open-pencil/vue/i18n'
import {useEditorStore} from '@/app/editor/active-store'
import {canEditMedia} from '@/app/editor/slides/media/actions'
import {slideTheme} from '@/app/editor/slides/themes'
import {paintWith} from '@/app/editor/slides/themes/presets'
import StylePicker from './StylePicker.vue'
import SlideSwatch from './SlideSwatch.vue'

const {node,slide}=defineProps<{node:SceneNode;slide:SceneNode}>()
const store=useEditorStore()
const t=useMessages('slideLayer')
const p=useMessages('slideTheme')
const groups={stroke:['none','solid','dashed','dotted'],shade:['none','low','medium','high']} as const
const actions=useMessages('slideCommands')
const widthsOpen=ref(false)
const options=usePopoverUI({content:'flex w-20 flex-col gap-0 rounded-lg bg-panel px-1 py-1 text-2xs text-surface'})
const field='h-6 w-[6.25rem] rounded-md bg-hover px-2 text-start tabular-nums'
const group='flex h-6 w-full items-center gap-0.5 rounded-md bg-hover p-0.5'
const item='grid h-5 min-w-0 flex-1 place-items-center rounded-[0.24rem] text-muted hover:text-surface aria-pressed:bg-panel aria-pressed:text-surface aria-pressed:shadow-xs'
const line=computed(()=>node.type==='LINE')
const corners=computed(()=>['RECTANGLE','STAR','POLYGON','FRAME','VECTOR','SHAPE_WITH_TEXT'].includes(node.type))
const strokeIndex=computed(()=>node.strokes.findIndex(paint=>paint.visible))
const stroke=computed(()=>node.strokes[strokeIndex.value])
const hex=computed(()=>stroke.value?colorToSRGBHex(stroke.value.color,store.graph.documentColorSpace).toUpperCase():'#000000')
const border=computed<Border>(()=>{
  if(!stroke.value)return 'none'
  const dash=stroke.value.dashPattern??node.dashPattern
  return identifyBorder(dash)
})
const shadow=computed(()=>identifyShade(node.effects))
const strength=computed(()=>shadeStrength(node.effects))
function update(patch:Partial<SceneNode>,label:string){
  if(!canEditMedia(store,store.graph.getNode(node.id)))return
  store.updateNodeWithUndo(node.id,patch,label)
  store.requestRender()
}
function radius(value:number){
  const n=Math.max(0,Math.min(10000,value))
  update({cornerRadius:n,independentCorners:false,topLeftRadius:n,topRightRadius:n,bottomLeftRadius:n,bottomRightRadius:n},t.value.corners)
}
function opacity(value:number){
  update({opacity:Math.max(0,Math.min(1,value/100))},p.value.opacity)
}
function num(event:Event,handler:(value:number)=>void){
  const el=event.target
  if(!(el instanceof HTMLInputElement))return
  const raw=el.value.replace(/%$/,'').replace(',','.').trim()
  const n=Number(raw)
  if(Number.isFinite(n)&&raw)handler(n)
  else el.value=el.defaultValue
}
function outline(mode:Border,weight=stroke.value?.weight??4){
  const index=Math.max(0,strokeIndex.value)
  const strokes=[...node.strokes]
  const dash=mode===border.value&&stroke.value?[...(stroke.value.dashPattern??node.dashPattern)]:dashPattern(mode)
  if(mode==='none'){
    if(line.value||!stroke.value)return
    for(const [i,s] of strokes.entries())if(s.visible)strokes[i]={...s,visible:false}
  }else{
    const previous:Stroke=stroke.value??strokes[index]??{...colorToFill('#000000',store.graph.documentColorSpace),align:line.value?'CENTER':'INSIDE',weight}
    strokes[index]={...previous,weight,visible:true,dashPattern:dash}
  }
  update({strokes,strokeStyleId:null,strokeWeight:weight,independentStrokeWeights:false,dashPattern:dash},t.value.border)
}
function paint(color:string,opacity:number,key?:string){
  const index=strokeIndex.value
  if(index<0)return
  const paints=[...node.strokes]
  const layer=paints[index]
  const binding='strokes/'+index+'/color'
  const variables={...node.boundVariables}
  const swatch=key?paintWith(slideTheme(store.graph,slide),key):null
  if(swatch?.ref)variables[binding]=swatch.ref
  else delete variables[binding]
  paints[index]={...layer,...colorToFill(color,store.graph.documentColorSpace),opacity,gradientStops:undefined,gradientTransform:undefined}
  update({strokes:paints,strokeStyleId:null,boundVariables:variables},t.value.border)
}
function shade(mode:Shade){
  update({effects:applyShade(node.effects,mode),effectStyleId:null},t.value.shadow)
}
function changeStrength(percent:number){
  update({effects:scaleShade(node.effects,percent),effectStyleId:null},actions.value.shadeOpacity)
}
function borderWidth(n:number){
  widthsOpen.value=false
  if(n<=0&&!line.value)outline('none')
  else outline(border.value,Math.max(.1,Math.min(1000,n)))
}
function blur(event:Event){if(event.target instanceof HTMLInputElement)event.target.blur()}
</script>
<template>
  <div class="flex flex-col" @keydown.enter.stop="blur">
    <label class="flex h-[49px] items-center justify-between border-b border-border px-4 font-medium">
      {{p.opacity}}<input :class="field" data-test-id="layer-opacity" :value="Number((node.opacity*100).toFixed(2))+'%'" @change="num($event,opacity)"/>
    </label>
    <template v-if="node.type!=='TEXT'">
      <label v-if="corners" class="flex h-[49px] items-center justify-between border-b border-border px-4 font-medium">
        {{t.corners}}<input :class="field" data-test-id="layer-radius" :value="Number(node.cornerRadius.toFixed(2))" @change="num($event,radius)"/>
      </label>
      <section class="flex flex-col gap-2 border-b border-border px-4 pt-3 pb-3.5">
        <h3 class="flex h-[21px] items-center justify-between font-semibold">{{t.border}}<StylePicker :node="node" kind="stroke"/></h3>
        <div :class="group">
          <button type="button" v-for="kind in groups.stroke" :key="kind" :disabled="kind==='none'&&line" :title="t[kind]" :aria-label="t[kind]" :class="item" :aria-pressed="border===kind" :data-layer-border="kind" @click="outline(kind)">
            <icon-lucide-ban v-if="kind==='none'" class="size-3.5"/>
            <svg v-else viewBox="0 0 20 12" class="h-3 w-5" fill="none" stroke="currentColor"><path d="M1 6h18" stroke-width="1.5" :stroke-dasharray="kind==='dotted'?'2 2':kind==='dashed'?'5 2':undefined"/></svg>
          </button>
        </div>
        <div v-if="stroke" class="grid grid-cols-2 gap-2">
          <div class="flex min-w-0 flex-col gap-1"><span class="truncate text-muted">{{p.color}}</span><SlideSwatch :node="node" :color="hex" :opacity="stroke.opacity" compact @choose="paint"/></div>
          <div class="flex min-w-0 flex-col gap-1"><span class="truncate text-muted">{{t.width}}</span>
            <div class="flex h-6 min-w-0 items-center rounded-md bg-hover px-1 focus-within:ring-1 focus-within:ring-accent">
              <icon-lucide-align-justify class="mx-1 size-3.5 shrink-0 text-muted"/>
              <input data-test-id="layer-stroke" :aria-label="t.width" class="h-full min-w-0 flex-1 bg-transparent px-1 tabular-nums outline-none" :value="Number(stroke.weight.toFixed(2))" @change="num($event,borderWidth)"/>
              <AppPopoverRoot v-model:open="widthsOpen">
                <PopoverTrigger as-child>
                  <button type="button" data-test-id="stroke-options" :aria-label="t.width" class="grid size-5 place-items-center rounded hover:bg-active"><icon-lucide-chevron-down class="size-3"/></button>
                </PopoverTrigger>
                <PopoverPortal>
                  <PopoverContent :class="options.content" :side-offset="6" align="end" @close-auto-focus.prevent>
                    <button v-for="value in borderWidths" :key="value" type="button" :disabled="!value&&line" :data-stroke-width="value" :aria-pressed="stroke.weight===value"
                      class="flex h-6 items-center justify-between rounded px-2 tabular-nums hover:bg-hover disabled:opacity-40 aria-pressed:bg-hover" @click="borderWidth(value)">
                      {{value}}<icon-lucide-check v-if="value===stroke.weight" class="size-3.5"/>
                    </button>
                  </PopoverContent>
                </PopoverPortal>
              </AppPopoverRoot>
            </div>
          </div>
        </div>
      </section>
      <section class="flex flex-col gap-2 border-b border-border px-4 pt-3 pb-3.5">
        <h3 class="flex h-[21px] items-center justify-between font-semibold">{{t.shadow}}<StylePicker :node="node" kind="effect"/></h3>
        <div :class="group">
          <button type="button" v-for="(kind,index) in groups.shade" :key="kind" :aria-label="t[kind]" :title="t[kind]" :class="item" :aria-pressed="shadow===kind" :data-layer-shadow="kind" @click="shade(kind)">
            <icon-lucide-ban v-if="kind==='none'" class="size-3.5"/>
            <span v-else class="mb-px size-2.5 rounded-[0.125rem] border border-current bg-panel" :style="{boxShadow:'0 '+index+'px '+(index+1)+'px currentColor'}"/>
          </button>
        </div>
        <label v-if="shadow!=='none'" class="flex min-w-0 items-center gap-2" :title="actions.shadeOpacity">
          <input type="range" min="0" max="100" step="1" :value="strength" class="h-1 min-w-0 flex-1 cursor-pointer accent-accent" :aria-label="actions.shadeOpacity" @change="num($event,changeStrength)"/>
          <span class="flex h-6 w-[6.25rem] items-center gap-1 rounded-md bg-hover px-2 tabular-nums">
            <icon-lucide-blend class="size-3.5 shrink-0 text-muted"/>
            <input data-test-id="layer-shadow-opacity" :aria-label="actions.shadeOpacity" class="min-w-0 flex-1 bg-transparent px-1" :value="strength" @change="num($event,changeStrength)"/>
            <span class="text-muted">%</span>
          </span>
        </label>
      </section>
    </template>
  </div>
</template>
