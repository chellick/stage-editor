<script setup lang="ts">
import {useObjectUrl} from '@vueuse/core'
import {computed,onScopeDispose,ref,shallowRef,useTemplateRef,watch} from 'vue'
import {drawMeshFrame} from '@open-pencil/core/canvas'
import {colorToSRGBHex} from '@open-pencil/scene-graph/color'
import {withMeshPointAt,type MeshGradient} from '@open-pencil/scene-graph/mesh'
import {useMessages} from '@open-pencil/vue/i18n'
import {useEditorStore} from '@/app/editor/active-store'
const mesh=defineModel<MeshGradient>({required:true})
const active=defineModel<number|null>('point',{default:0})
const {ratio}=defineProps<{ratio:number}>()
const store=useEditorStore()
const panels=useMessages('panels')
const root=useTemplateRef('root')
const drag=ref<number>()
const picture=shallowRef<Blob>()
const url=useObjectUrl(picture)
const size=computed(()=>({width:Math.min(620,Math.round(450*ratio)),height:Math.min(450,Math.round(620/ratio))}))
let next=0
function draw(){
 next=0
 const ck=store.renderer?.ck
 if(!ck)return
 const data=drawMeshFrame(ck,mesh.value,size.value)
 if(data)picture.value=new Blob([new Uint8Array(data)],{type:data[0]===137?'image/png':'image/jpeg'})
}
watch(mesh,()=>{if(!next)next=requestAnimationFrame(draw)},{immediate:true})
onScopeDispose(()=>cancelAnimationFrame(next))
function start(e:PointerEvent,index:number){
  if(e.currentTarget instanceof HTMLElement)e.currentTarget.setPointerCapture(e.pointerId)
  drag.value=index;active.value=index
}
function move(e:PointerEvent){
  const rect=root.value?.getBoundingClientRect()
  if(drag.value===undefined||!rect)return
  mesh.value=withMeshPointAt(mesh.value,drag.value,{x:(e.clientX-rect.x)/rect.width,y:(e.clientY-rect.y)/rect.height})
}
</script>
<template>
 <div ref="root" data-test-id="art-mesh-preview" class="relative max-h-full max-w-full" :style="{width:size.width+'px',aspectRatio:ratio}">
   <img v-if="url" :src="url" class="pointer-events-none absolute inset-0 size-full select-none" alt=""/>
   <button v-for="({position},i) in mesh.points" :key="i" type="button" class="absolute size-4 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none rounded-full border-[2px] border-white shadow-[0_0_1px_1px_#0006] aria-pressed:ring-2 aria-pressed:ring-[#0D99FF] active:cursor-grabbing"
     :style="{left:100*position.x+'%',top:100*position.y+'%',background:colorToSRGBHex(mesh.colors[i],store.graph.documentColorSpace)}"
     :aria-label="panels.meshPoint({column:i%mesh.columns+1,row:Math.floor(i/mesh.columns)+1})" :data-mesh-handle="i" :aria-pressed="active===i"
     @pointerdown.stop.prevent="start($event,i)" @pointermove="move" @lostpointercapture="drag=undefined" @click="active=i"/>
 </div>
</template>
