<script setup lang="ts">
import {computed,onMounted,ref} from 'vue'
import {textRangeRects} from '@open-pencil/core/io/formats/raster'
import type {SlidePlacement} from '@open-pencil/core/present'
import type {SceneNode,HyperlinkTarget} from '@open-pencil/scene-graph'
import {getWorldMatrix} from '@open-pencil/scene-graph/coordinate'
import {readLayerLink} from '@open-pencil/scene-graph/slides'
import Matrix from '@open-pencil/scene-graph/matrix'
import {useSceneComputed} from '@open-pencil/vue/internal/scene-computed'
import {useEditorStore} from '@/app/editor/active-store'
import type {MediaSurface} from '@/app/editor/slides/media/playback'
import {stageHost} from '@/app/stage/host'
import {stageError} from '@/app/stage/session'

const {surface,placement,faded}=defineProps<{surface:MediaSurface;placement:SlidePlacement;faded:ReadonlySet<string>}>()
const emit=defineEmits<{go:[index:number]}>()
const store=useEditorStore()
const ready=ref(false)
onMounted(()=>{ready.value=true})
const slide=useSceneComputed(()=>{
  const show=store.state.presentation
  return show&&!show.moving?store.graph.getNode(show.slideIds[show.index]):undefined
})
interface Hit {id:string;label:string;link:HyperlinkTarget;style:Record<string,string>}
const targets=useSceneComputed(()=>{
  const current=slide.value
  const hits:Hit[]=[]
  if(!current||!ready.value)return hits
  const graph=store.graph
  const renderer=surface.getRenderer()??store.canvasRenderers.find(r=>!r.destroyed&&r.fontsLoaded)
  const origin=graph.getAbsolutePosition(current.id)
  const base=Matrix.translated(-origin.x,-origin.y)
  function collect(node:SceneNode){
    if(!node.visible||node.opacity<=0||faded.has(node.id))return
    const whole=readLayerLink(node)
    if(whole&&(whole.type==='NODE'||/^(https?:\/\/|mailto:|tel:)/i.test(whole.value))){
      const [a,c,x,b,d,y]=Matrix.multiply(base,getWorldMatrix(node,graph))
      hits.push({id:node.id,link:whole,label:node.name,style:{
        width:node.width+'px',height:node.height+'px',
        transform:'matrix('+[a,b,c,d,x,y].join(',')+')'
      }})
    }
    if(node.type==='TEXT'){
      for(const run of node.styleRuns){
        const link=run.style.hyperlink
        if(!link||!link.value||link.type==='URL'&&!/^(https?:\/\/|mailto:|tel:)/i.test(link.value))continue
        const rects=renderer?textRangeRects(renderer,node,{start:run.start,end:run.start+run.length}):[{x:0,y:0,width:node.width,height:node.height}]
        const label=node.text.slice(run.start,run.start+run.length)
        for(const [i,rect] of rects.entries()){
          const [a,c,x,b,d,y]=Matrix.multiply(base,getWorldMatrix(node,graph),Matrix.translated(rect.x,rect.y))
          hits.push({id:node.id+'-'+run.start+'-'+i,link,label,style:{
            width:rect.width+'px',height:rect.height+'px',
            transform:'matrix('+[a,b,c,d,x,y].join(',')+')'
          }})
        }
      }
    }
    for(const id of node.childIds){
      const child=graph.getNode(id)
      if(child)collect(child)
    }
  }
  collect(current)
  return hits
})
const layout=computed(()=>({
  width:slide.value?.width+'px',height:slide.value?.height+'px',
  transform:'translate('+placement.x+'px,'+placement.y+'px) scale('+placement.scale+')'
}))
async function go(link:HyperlinkTarget){
  if(link.type==='NODE'){
    const target=store.graph.closest(link.value,n=>n.type==='SLIDE')
    const index=target?store.state.presentation?.slideIds.indexOf(target.id):-1
    if(index!==undefined&&index>=0)emit('go',index)
  }else if(stageHost){
    try{await stageHost.confirmLink(link.value)}catch(error){stageError(error)}
  }else{
    window.open(link.value,'_blank','noopener,noreferrer')
  }
}
</script>
<template>
  <div v-if="targets.length" dir="ltr" class="pointer-events-none absolute start-0 top-0 origin-top-left overflow-hidden" :style="layout">
    <button v-for="target in targets" :key="target.id" type="button" class="pointer-events-auto absolute start-0 top-0 origin-top-left cursor-pointer rounded-sm hover:bg-blue-500/10 focus-visible:outline-2 focus-visible:outline-accent"
      :style="target.style" :aria-label="target.label" :title="target.link.type==='URL'?target.link.value:target.label" data-slot="show-control" :data-slide-link="target.link.type"
      @click.stop="go(target.link)" @pointerdown.stop @pointerup.stop/>
  </div>
</template>
