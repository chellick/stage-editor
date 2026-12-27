<script setup lang="ts">
import {computed,defineAsyncComponent} from 'vue'
import {colorToFill,readableForeground} from '@open-pencil/scene-graph/color'
import {photoUrl} from '@/app/editor/slides/templates/editions/photographs'
import type {Design,Part} from '@/app/editor/slides/templates/designs'
import {paintWith,palette,textWith,type DeckTheme} from '@/app/editor/slides/themes/presets'
const DataPreview=defineAsyncComponent(()=>import('../data/DataPreview.vue'))
const {design,theme}=defineProps<{design:Design;theme:DeckTheme}>()
const css=(n:number)=>n/19.2+'cqw'
type ViewPart=Exclude<Part,{type:'STACK'}>
function flatten(item:Part):ViewPart[]{
  if(item.type!=='STACK')return [item]
  return item.layers.map(layer=>({...layer,x:item.x+layer.x,y:item.y+layer.y}))
}
function style(part:ViewPart){
  const box={left:css(part.x),top:css(part.y),width:css(part.width),height:css(part.height)}
  if(part.type==='CHART'||part.type==='TABLE')return box
  const color=palette(theme,part.color)
  const alpha=paintWith(theme,part.color).alpha??1
  if(part.type==='TEXT'){
    const face=textWith(theme,part.style)
    return {...box,color,opacity:alpha,whiteSpace:'pre-line' as const,fontFamily:JSON.stringify(face.family)+',Inter,sans-serif',fontWeight:face.weight,fontSize:css(face.size*part.scale),
      lineHeight:face.line+'%',letterSpacing:face.tracking/100+'em',fontStyle:face.italic?'italic':'normal',
      textAlign:part.align==='CENTER'?'center' as const:part.align==='RIGHT'?'right' as const:'left' as const}
  }
  return {...box,background:color,opacity:alpha*(part.opacity??1),borderRadius:part.type==='ELLIPSE'?'50%':css(part.radius)}
}
const layers=computed(()=>design.parts.flatMap(flatten))
function tableHeader(background:string){
  return {background,color:readableForeground(colorToFill(background).color).r>.5?'#FFFFFF':'#1C1D22'}
}
</script>
<template>
  <span aria-hidden="true" dir="ltr" class="relative block aspect-video w-full overflow-hidden rounded-md [container-type:inline-size]"
    :style="{background:palette(theme,design.paper)}">
    <span v-for="(part,i) in layers" :key="i" class="absolute block" :style="style(part)">
      <template v-if="part.type==='TEXT'">{{part.value}}</template>
      <span v-else-if="part.type==='TABLE'" class="flex size-full flex-col overflow-hidden bg-white text-black">
        <span v-for="(row,y) in part.table.rows" :key="y" class="flex w-full flex-1 items-center border-b-[0.12cqw] border-black/15 px-[1cqw] text-[1.65cqw]" :style="y||!part.table.header?undefined:tableHeader(part.table.color)">
          <span v-for="(value,j) in row" :key="j" class="flex-1 truncate" :class="j?'text-end':''">{{value}}</span>
        </span>
      </span>
      <DataPreview v-else-if="part.type==='CHART'" thumbnail :block="{type:'chart',values:part.chart}"
        :width="part.width" :height="part.height" :paper="palette(theme,design.paper)"/>
      <img v-else-if="part.image" alt="" class="size-full object-cover" :src="photoUrl(part.image,true)" decoding="async" draggable="false"/>
      <span v-else-if="part.placeholder" class="flex size-full items-center justify-center">
        <icon-lucide-image class="size-[5cqw] opacity-40" :style="{color:palette(theme,'muted')}"/>
      </span>
    </span>
  </span>
</template>
