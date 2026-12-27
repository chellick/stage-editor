<script setup lang="ts">
import {useFileDialog} from '@vueuse/core'
import {computed,ref} from 'vue'
import {resolveEditorProfile} from '@open-pencil/core'
import type {Fill,SceneNode} from '@open-pencil/scene-graph'
import {colorToFill,colorToSRGBHex} from '@open-pencil/scene-graph/color'
import {defaultGradientStops,DEFAULT_GRADIENT_TRANSFORM,IDENTITY_GRADIENT_TRANSFORM,isGradientFill,linearGradientTransform,type GradientFillType} from '@open-pencil/scene-graph/gradient'
import {readSlideMedia,withSlideMedia,withMediaAppearance} from '@open-pencil/scene-graph/slides'
import {useMessages} from '@open-pencil/vue/i18n'
import {useSceneComputed} from '@open-pencil/vue/internal/scene-computed'
import {useEditorStore} from '@/app/editor/active-store'
import {replaceSlideMedia,setMediaBackground} from '@/app/editor/slides/media/actions'
import {BACKGROUND_MEDIA_ACCEPT} from '@/app/editor/slides/media/files'
import StylePicker from '@/components/slides/inspector/StylePicker.vue'
import SlideSwatch from '@/components/slides/inspector/SlideSwatch.vue'
import {slideTheme,readPart,partInfo} from '@/app/editor/slides/themes'
import {hex} from '@/app/editor/slides/themes/presets'
import {stageError} from '@/app/stage/session'
import IconButton from '@/components/ui/button/IconButton.vue'
import MediaLook from '@/components/slides/media/MediaLook.vue'
import MediaSection from '@/components/slides/media/MediaSection.vue'

const {slide}=defineProps<{slide:SceneNode}>()
const store=useEditorStore()
const labels=useMessages('slides')
const t=useMessages('slideTheme')
const object=useMessages('slideLayer')
const layer=computed(()=>slide.type!=='SLIDE')
const header=computed(()=>layer.value?object.value.fill:labels.value.background)
type Mode='none'|'solid'|'gradient'|'media'
const modes=computed<Mode[]>(()=>layer.value&&slide.type!=='TEXT'?['none','solid','gradient','media']:['solid','gradient','media'])
function name(kind:Mode){return kind==='none'?object.value.none:t.value[kind]}
const gradTypes:Record<GradientFillType,'linear'|'angular'|'radial'|'diamond'>={
  GRADIENT_LINEAR:'linear',GRADIENT_RADIAL:'radial',GRADIENT_ANGULAR:'angular',GRADIENT_DIAMOND:'diamond'
}
const dialog=useFileDialog({accept:BACKGROUND_MEDIA_ACCEPT,multiple:false,reset:true})
const busy=ref(false)
const editable=useSceneComputed(()=>{
  const profile=resolveEditorProfile(store.state)
  return profile.edits&&profile.layerEdits==='all'&&!slide.locked
})
const bg=useSceneComputed(()=>readSlideMedia(slide))
const fill=useSceneComputed<Fill>(()=>slide.fills.find(f=>f.visible)??slide.fills[0]??colorToFill('#FFFFFF',store.graph.documentColorSpace))
const mode=useSceneComputed<Mode>(()=>layer.value&&slide.type!=='TEXT'&&!slide.fills.some(p=>p.visible)?'none':isGradientFill(fill.value.type)?'gradient':fill.value.type==='VIDEO'||fill.value.type==='IMAGE'?'media':'solid')
const profile=()=>store.graph.documentColorSpace
const rgb=(color:Fill['color'])=>colorToSRGBHex(color,profile()).toUpperCase()
const color=useSceneComputed(()=>{
  const key='fills/'+Math.max(0,slide.fills.findIndex(p=>p.visible))+'/color'
  const variable=slide.boundVariables[key]
  const resolved=variable?store.graph.resolveColorVariableForNode(slide.id,variable):undefined
  return rgb(resolved??fill.value.color)
})
const percent=computed(()=>Math.round(fill.value.opacity*100))
const stops=computed(()=>fill.value.gradientStops??defaultGradientStops(fill.value.color))
const swatch=computed(()=>'linear-gradient(90deg, '+stops.value.map(stop=>rgb(stop.color)+' '+(stop.position*100)+'%').join(',')+')')
const angle=computed(()=>{
  const m=fill.value.gradientTransform??DEFAULT_GRADIENT_TRANSFORM
  return (Math.round(Math.atan2(m.m01,m.m00)*180/Math.PI)+360)%360
})
const field='h-6 min-w-0 rounded-[0.3rem] bg-hover px-2 text-2xs tabular-nums'
function commit(paint:Fill|null,reset=false,swatchId?:string){
  const graph=store.graph
  const actual=graph.getNode(slide.id)
  if(!editable.value||!actual)return
  const first=actual.fills.findIndex(p=>p.visible)
  const index=Math.max(0,first)
  const fills=[...actual.fills]
  if(paint)fills[index]=paint
  else for(const [i,p] of fills.entries())if(p.visible)fills[i]={...p,visible:false}
  const key='fills/'+index+'/color'
  const bound={...actual.boundVariables}
  const patch:Partial<SceneNode>={fills}
  const ranged=slide.type==='TEXT'&&store.state.editingTextId===slide.id&&!!store.textEditor?.getSelectionRange()
  if(reset){
    if(swatchId){
      const parent=graph.closest(actual.id,n=>n.type==='SLIDE')
      const theme=slideTheme(graph,parent)
      const token=theme.paints.find(p=>p.id===swatchId)
      if(token?.ref)bound[key]=token.ref
      else delete bound[key]
    }else delete bound[key]
    patch.boundVariables=bound
    if(!ranged){
      patch.fillStyleId=null
      const info=readPart(actual)
      const data=withMediaAppearance({pluginData:withSlideMedia(actual,null)},null)
      patch.pluginData=swatchId||info?partInfo({...info,color:swatchId},{pluginData:data}):data
    }
  }
  if(ranged)store.updateNodeWithUndo(slide.id,patch,header.value)
  else store.recordEdit({label:header.value,selection:'keep',ownStep:true},()=>{
    graph.updateNode(slide.id,store.layerChanges(slide.id,patch))
  })
  store.requestRender()
}
function swatchColor(value:string,opacity:number,key?:string){
  commit({...colorToFill(value,profile()),opacity},true,key)
}
function choose(next:Mode){
  if(next==='media'){dialog.open();return}
  if(next===mode.value)return
  if(next==='none'){commit(null,true);return}
  const before=fill.value
  const color=before.type==='SOLID'?before.color:before.gradientStops?.[0]?.color??colorToFill('#FFFFFF',profile()).color
  const solid:Fill={type:'SOLID',color,visible:true,opacity:before.opacity}
  commit(next==='solid'?solid:{...solid,type:'GRADIENT_LINEAR',gradientStops:defaultGradientStops(color),gradientTransform:{...DEFAULT_GRADIENT_TRANSFORM}},true)
}
dialog.onChange(async files=>{
  const file=files?.item(0)
  if(!file||!editable.value||busy.value)return
  busy.value=true
  try{
    if(layer.value)await replaceSlideMedia(store,slide.id,file)
    else await setMediaBackground(store,slide.id,file)
  }catch(error){stageError(error)}
  finally{busy.value=false}
})
function toColor(e:Event,index?:number){
  const element=e.target
  if(!(element instanceof HTMLInputElement))return
  const value=hex(element.value)
  if(!value){element.value=(index===undefined?color.value:rgb(stops.value[index].color)).slice(1);return}
  const newColor=colorToFill(value,profile()).color
  if(index===undefined)commit({...fill.value,color:newColor},true)
  else commit({...fill.value,gradientStops:stops.value.map((s,i)=>index===i?{...s,color:{...newColor,a:s.color.a}}:s)})
}
function number(e:Event,handler:(value:number)=>void){
  if(!(e.target instanceof HTMLInputElement))return
  const value=Number(e.target.value.replace(/[%°]/g,'').trim())
  if(Number.isFinite(value))handler(value)
}
function opacity(value:number){commit({...fill.value,opacity:Math.min(1,Math.max(0,value/100))})}
function position(value:number,at:number){
  const items=stops.value.map((stop,i)=>i===at?{...stop,position:Math.min(1,Math.max(0,value/100))}:stop)
  commit({...fill.value,gradientStops:items.sort((a,b)=>a.position-b.position)})
}
function alpha(value:number,at:number){
  commit({...fill.value,gradientStops:stops.value.map((s,i)=>i===at?{...s,color:{...s.color,a:Math.min(1,Math.max(0,value/100))}}:s)})
}
function add(){
  const prev=stops.value
  if(prev.length<2||prev.length>=32)return
  let start=0
  for(let i=1;i<prev.length-1;i++){
    if(prev[i+1].position-prev[i].position>prev[start+1].position-prev[start].position)start=i
  }
  const left=prev[start],right=prev[start+1]
  const mid=(k:keyof Fill['color'])=>(left.color[k]+right.color[k])/2
  const next={position:(right.position+left.position)/2,color:{r:mid('r'),g:mid('g'),b:mid('b'),a:mid('a')}}
  const items=[...prev]
  items.splice(start+1,0,next)
  commit({...fill.value,gradientStops:items})
}
function reverse(){
  commit({...fill.value,gradientStops:[...stops.value].reverse().map(s=>({...s,position:1-s.position}))})
}
function gradient(event:Event){
  const element=event.target
  if(!(element instanceof HTMLSelectElement))return
  const next=Object.keys(gradTypes).find(type=>type===element.value)
  if(!next)return
  const type=next as GradientFillType
  commit({...fill.value,type,gradientTransform:type==='GRADIENT_LINEAR'?{...DEFAULT_GRADIENT_TRANSFORM}:{...IDENTITY_GRADIENT_TRANSFORM}})
}
function rotate(degrees:number){
  const theta=degrees*Math.PI/180
  const c=Math.cos(theta),s=Math.sin(theta)
  const length=Math.abs(c)+Math.abs(s)
  const dx=c*length/2,dy=s*length/2
  const transform=linearGradientTransform({x:.5-dx,y:.5-dy},{x:.5+dx,y:.5+dy})
  commit({...fill.value,gradientTransform:transform})
}
function confirmKey(event:KeyboardEvent){
  if(event.target instanceof HTMLInputElement){event.preventDefault();event.target.blur()}
}
</script>
<template>
  <section class="flex flex-col gap-2 border-b border-border px-4 py-3 text-2xs" @keydown.enter.stop="confirmKey">
    <h3 class="flex h-5 items-center justify-between font-semibold">{{header}}<StylePicker :node="slide" kind="fill"/></h3>
    <div class="flex h-6 w-full shrink-0 items-center gap-0.5 rounded-md bg-hover p-0.5">
      <button v-for="kind in modes" :key="kind" type="button" class="flex h-5 min-w-0 flex-1 items-center justify-center rounded-[0.24rem] text-muted hover:text-surface aria-pressed:bg-panel aria-pressed:text-surface aria-pressed:shadow-xs"
        :aria-label="name(kind)" :title="name(kind)" :data-background="kind" :disabled="!editable||busy" :aria-pressed="kind===mode" @click="choose(kind)">
        <icon-lucide-ban v-if="kind==='none'" class="size-3.5"/>
        <span v-else-if="kind==='solid'" class="size-3 rounded-[0.15rem] bg-current"/>
        <span v-else-if="kind==='gradient'" class="size-3 rounded-[0.15rem] border border-current/20 bg-linear-to-br from-current to-transparent"/>
        <icon-lucide-image v-else class="size-3.5"/>
      </button>
    </div>
    <div v-if="mode==='solid'" class="flex h-6 w-full items-center rounded-md bg-hover px-1" dir="ltr">
      <SlideSwatch :node="slide" :color="color" :opacity="fill.opacity" @choose="swatchColor"/>
      <input :value="color.slice(1)" :disabled="!editable" data-test-id="slide-background" class="h-full min-w-0 flex-1 bg-transparent px-2 uppercase" maxlength="7" :aria-label="header+' HEX'" @change="toColor($event)"/>
      <input :value="percent+'%'" :disabled="!editable" class="h-4 w-13 border-s border-border bg-transparent px-1 text-center tabular-nums" :aria-label="t.opacity" data-test-id="slide-opacity" @change="number($event,opacity)"/>
    </div>
    <template v-if="mode==='gradient'">
      <div class="flex h-6 items-center gap-1">
        <select :class="field" class="grow" :value="fill.type" :aria-label="t.gradient" data-test-id="gradient-kind" @change="gradient">
          <option v-for="(label,id) in gradTypes" :key="id" :value="id">{{t[label]}}</option>
        </select>
        <input v-if="fill.type==='GRADIENT_LINEAR'" :class="field" class="w-12" :value="angle+'°'" :aria-label="t.angle" @change="number($event,rotate)"/>
        <IconButton v-if="fill.type==='GRADIENT_LINEAR'" :label="t.flip" class="size-6" @click="rotate(angle+90)"><icon-lucide-rotate-cw class="size-3.5"/></IconButton>
        <IconButton :label="t.reverse" class="size-6" @click="reverse"><icon-lucide-arrow-left-right class="size-3.5"/></IconButton>
      </div>
      <button type="button" :aria-label="t.addStop" class="relative mb-1 h-5 rounded border border-border" :style="{background:swatch}" @click="add">
        <span v-for="(stop,i) in stops" :key="i" class="absolute -bottom-1 size-2.5 -translate-x-1/2 rounded-[0.2rem] border-2 border-white shadow-sm ring-1 ring-black/15" :style="{left:stop.position*100+'%',background:rgb(stop.color)}"/>
      </button>
      <div v-for="(stop,i) in stops" :key="i" :data-stop="i" class="flex gap-1" dir="ltr">
        <input :aria-label="t.position" :value="Math.round(stop.position*100)+'%'" :class="field" class="w-11 px-1 text-center" @change="number($event,v=>position(v,i))"/>
        <div class="flex min-w-0 flex-1 items-center gap-1 rounded bg-hover px-1">
          <label class="relative size-4 shrink-0 overflow-hidden rounded-sm border border-black/10" :style="{background:rgb(stop.color)}">
            <input type="color" :aria-label="t.stop+' '+(i+1)" class="absolute inset-0 h-full w-full cursor-pointer opacity-0" :value="rgb(stop.color)" @change="toColor($event,i)"/>
          </label>
          <input :value="rgb(stop.color).slice(1)" maxlength="7" :data-stop-hex="i" :aria-label="t.stop+' HEX'" class="h-6 min-w-0 flex-1 bg-transparent uppercase" @change="toColor($event,i)"/>
          <input :value="Math.round(stop.color.a*100)+'%'" class="h-4 w-10 border-s border-border bg-transparent text-center" :aria-label="t.opacity" @change="number($event,v=>alpha(v,i))"/>
        </div>
        <IconButton :label="t.remove" class="size-6" :disabled="stops.length<=2" @click="commit({...fill,gradientStops:stops.filter((_,k)=>k!==i)})"><icon-lucide-minus class="size-3.5"/></IconButton>
      </div>
      <button type="button" data-test-id="gradient-add" class="flex h-6 items-center justify-center gap-1 rounded-md hover:bg-hover" @click="add"><icon-lucide-plus class="size-3.5"/>{{t.addStop}}</button>
    </template>
    <MediaLook v-if="mode==='media'" :key="slide.id" :node="slide" background @clear="choose('solid')"/>
    <label v-if="mode==='gradient'||mode==='media'" class="flex items-center justify-between text-muted">{{t.opacity}}
      <input :class="field" class="w-16 text-surface" :value="percent+'%'" @change="number($event,opacity)"/>
    </label>
  </section>
  <MediaSection v-if="bg" :key="slide.id+bg.hash" :node="slide" :media="bg"/>
</template>
