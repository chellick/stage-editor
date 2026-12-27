<script setup lang="ts">
import {useDevicePixelRatio} from '@vueuse/core'
import {useTemplateRef,watchPostEffect} from 'vue'
import type {SceneNode} from '@open-pencil/scene-graph'
import {getWorldMatrix} from '@open-pencil/scene-graph/coordinate'
import {slideRows} from '@open-pencil/scene-graph/slides'
import {useEditorStore} from '@/app/editor/active-store'

const {outlines,labels,width,height}=defineProps<{outlines:boolean;labels:boolean;width:number;height:number}>()
const store=useEditorStore()
const {pixelRatio}=useDevicePixelRatio()
const canvas=useTemplateRef<HTMLCanvasElement>('display')
function shape(ctx:CanvasRenderingContext2D,node:SceneNode){
  const w=node.width,h=node.height
  const path=node.vectorNetwork
  ctx.beginPath()
  if(path){
    for(const s of path.segments){
      const start=path.vertices[s.start],end=path.vertices[s.end]
      if(!start||!end)continue
      ctx.moveTo(start.x,start.y)
      ctx.bezierCurveTo(start.x+s.tangentStart.x,start.y+s.tangentStart.y,end.x+s.tangentEnd.x,end.y+s.tangentEnd.y,end.x,end.y)
    }
  }else if(node.type==='ELLIPSE')ctx.ellipse(w/2,h/2,w/2,h/2,0,0,Math.PI*2)
  else if(node.type==='LINE'){ctx.moveTo(0,0);ctx.lineTo(w,h)}
  else if(node.type==='POLYGON'||node.type==='STAR'){
    const points=Math.min(1000,Math.max(3,node.pointCount))*(node.type==='STAR'?2:1)
    for(let i=0;i<points;i++){
      const radius=node.type==='STAR'&&i%2?node.starInnerRadius:1
      const angle=Math.PI*2*i/points
      ctx.lineTo((1+Math.sin(angle)*radius)*w/2,(1-Math.cos(angle)*radius)*h/2)
    }
    ctx.closePath()
  }else ctx.roundRect(0,0,w,h,Math.max(0,node.cornerRadius))
  ctx.stroke()
}
watchPostEffect(()=>{
  const surface=canvas.value
  const ctx=surface?.getContext('2d')
  if(!surface||!ctx||!width||!height)return
  const scale=pixelRatio.value
  const {state,graph}=store
  const dark=state.theme==='dark'
  const {zoom,panX,panY,hoveredNodeId,selectedIds}=state
  void state.sceneVersion
  const w=Math.ceil(width*scale),h=Math.ceil(height*scale)
  if(surface.width!==w||surface.height!==h){surface.width=w;surface.height=h}
  ctx.setTransform(scale,0,0,scale,0,0)
  ctx.clearRect(0,0,width,height)
  if(outlines){
    ctx.fillStyle=dark?'rgba(30,30,30,.91)':'rgba(248,248,248,.88)'
    ctx.fillRect(0,0,width,height)
  }
  const names:{x:number;y:number;name:string;selected:boolean}[]=[]
  const trace=(node:SceneNode)=>{
    if(!node.visible&&node.type!=='SLIDE')return
    const [a,c,X,b,d,Y]=getWorldMatrix(node,graph)
    const x=panX+X*zoom,y=panY+Y*zoom
    const edgeX=zoom*node.width,edgeY=zoom*node.height
    const left=x+Math.min(0,a*edgeX)+Math.min(0,c*edgeY)
    const top=y+Math.min(0,b*edgeX)+Math.min(0,d*edgeY)
    const right=left+Math.abs(a*edgeX)+Math.abs(c*edgeY)
    const bottom=top+Math.abs(b*edgeX)+Math.abs(d*edgeY)
    const inside=right>=0&&bottom>=0&&left<=width&&top<=height
    if(!inside&&(node.type==='SLIDE'||node.clipsContent))return
    const selected=selectedIds.has(node.id)||node.id===hoveredNodeId
    if(inside&&outlines){
      ctx.setTransform(a*scale*zoom,b*scale*zoom,c*scale*zoom,d*scale*zoom,x*scale,y*scale)
      const component=node.type==='COMPONENT'||node.type==='INSTANCE'
      if(selected)ctx.strokeStyle=dark?'#60baff':'#008af5'
      else if(component)ctx.strokeStyle=dark?'#c198ff':'#8949d6'
      else ctx.strokeStyle=dark?'#d4d4d4':'#2e3135'
      ctx.lineWidth=(selected?1.5:0.85)/Math.max(zoom,0.001)
      shape(ctx,node)
    }
    if(inside&&labels&&node.type!=='SLIDE'&&(selected||(node.type==='FRAME'||node.type==='INSTANCE'||node.type==='COMPONENT')&&right-left>80)){
      names.push({x:left,y:Math.max(top-5,14),name:node.name,selected})
    }
    if(outlines||labels)for(const child of graph.getChildren(node.id))trace(child)
  }
  if(state.focusedSlideId){
    const active=graph.getNode(state.focusedSlideId)
    if(active)trace(active)
  }else for(const row of slideRows(graph,state.currentPageId))for(const slide of row)trace(slide)
  if(!names.length)return
  ctx.setTransform(scale,0,0,scale,0,0)
  ctx.font='500 11px Inter, sans-serif'
  const occupied=new Map<number,number>()
  for(const name of names.sort((a,b)=>a.x-b.x)){
    const row=Math.round(name.y/16)
    if(!name.selected&&(occupied.get(row)??-1)>name.x)continue
    ctx.fillStyle=name.selected?'#007bdc':'#42454a'
    const size=Math.min(180,ctx.measureText(name.name).width)
    ctx.beginPath()
    ctx.roundRect(name.x,name.y-12,size+8,16,3)
    ctx.fill()
    ctx.fillStyle='#fff'
    ctx.fillText(name.name,name.x+4,name.y,180)
    occupied.set(row,name.x+size+14)
  }
})
</script>
<template>
  <canvas ref="display" class="pointer-events-none absolute inset-0 z-[1] h-full w-full" aria-hidden="true" data-test-id="deck-outlines"/>
</template>
