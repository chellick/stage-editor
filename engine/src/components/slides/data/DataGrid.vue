<script setup lang="ts">
import {useElementSize} from '@vueuse/core'
import {computed,nextTick,ref,useTemplateRef} from 'vue'
import {cellsToText,parseCells} from '@open-pencil/core/io/tabular'
import {useMessages} from '@open-pencil/vue/i18n'
import {columnName,pasteCells} from '@/app/editor/slides/data/ranges'

const {rows,bad,merged}=defineProps<{rows:string[][];bad:Set<string>;merged:boolean}>()
const row=defineModel<number>('row',{required:true})
const col=defineModel<number>('col',{required:true})
const emit=defineEmits<{change:[rows:string[][],sameCell?:string];problem:[message:string]}>()
const t=useMessages('slideData')
const sheet=useTemplateRef<HTMLElement>('sheet')
const {height}=useElementSize(sheet)
const scroll=ref(0)
const rowHeight=32,cellWidth=122
const anchor=ref<{x:number;y:number}>()
const range=computed(()=>{
 const x=anchor.value?.x??col.value,y=anchor.value?.y??row.value
 const x0=Math.min(x,col.value),x1=Math.max(x,col.value),y0=Math.min(y,row.value),y1=Math.max(y,row.value)
 return {x0,y0,x1,y1}
})
const width=computed(()=>rows[0].length)
const first=computed(()=>Math.max(0,Math.floor(scroll.value/rowHeight)-3))
const visible=computed(()=>Array.from({length:Math.max(0,Math.min(rows.length-first.value,Math.ceil(height.value/rowHeight)+8))},(_,i)=>i+first.value))
function selected(y:number,x:number){
 const {x0,x1,y0,y1}=range.value
 return x>=x0&&x<=x1&&y>=y0&&y<=y1
}
function active(y:number,x:number){return y===row.value&&x===col.value}
function name(y:number,x:number){return columnName(x)+(y+1)}
function focus(y:number,x:number,extend=false){
 const el=sheet.value
 if(!el)return
 if(extend)anchor.value??={x:col.value,y:row.value}
 else anchor.value=undefined
 row.value=Math.max(0,Math.min(rows.length-1,y))
 col.value=Math.max(0,Math.min(width.value-1,x))
 const top=row.value*rowHeight,left=col.value*cellWidth
 if(top<el.scrollTop)el.scrollTop=top
 else if(top+rowHeight*2>el.scrollTop+el.clientHeight)el.scrollTop=top-el.clientHeight+rowHeight*2
 if(left<el.scrollLeft)el.scrollLeft=left
 else if(left+cellWidth+36>el.scrollLeft+el.clientWidth)el.scrollLeft=left+cellWidth+36-el.clientWidth
 scroll.value=el.scrollTop
 void nextTick(()=>{
   const input=el.querySelector('input')
   input?.focus({preventScroll:true})
   input?.select()
 })
}
function update(event:Event){
 const target=event.target
 if(!(target instanceof HTMLInputElement)||!rows[row.value])return
 const values=rows.slice()
 values[row.value]=values[row.value].slice()
 values[row.value][col.value]=target.value
 emit('change',values,name(row.value,col.value))
}
function paste(event:ClipboardEvent){
 const data=event.clipboardData?.getData('text/plain')
 if(!data||!/[\t\n\r]/.test(data))return
 event.preventDefault()
 event.stopPropagation()
 try{
   const source=parseCells(data,data.includes('\t')?'\t':undefined)
   const result=pasteCells(rows,source,row.value,col.value)
   if(merged)return emit('problem',t.value.merged)
   if(!result)return emit('problem',t.value.format)
   emit('change',result)
   anchor.value=undefined
 }catch{emit('problem',t.value.format)}
}
function copy(event:ClipboardEvent){
 if(!anchor.value)return
 const {x0,x1,y0,y1}=range.value
 const content=rows.slice(y0,y1+1).map(r=>r.slice(x0,x1+1))
 event.preventDefault()
 event.clipboardData?.setData('text/plain',cellsToText(content))
}
function clear(){
 const {x0,x1,y0,y1}=range.value
 const result=rows.map((r,y)=>y>=y0&&y<=y1?r.map((cell,x)=>x>=x0&&x<=x1?'':cell):r)
 emit('change',result)
}
function navigate(event:KeyboardEvent){
 if(event.isComposing)return
 const target=event.target
 const typing=target instanceof HTMLInputElement&&target.selectionStart===target.selectionEnd&&target.value.length>0
 const extend=event.shiftKey
 let x=col.value,y=row.value
 switch(event.key){
  case 'ArrowDown':y++;break
  case 'ArrowUp':y--;break
  case 'ArrowRight':if(typing&&!extend)return;x++;break
  case 'ArrowLeft':if(typing&&!extend)return;x--;break
  case 'Enter':
    if(event.metaKey||event.ctrlKey)return
    event.preventDefault()
    focus(y+(extend?-1:1),x)
    return
  case 'Tab':
    event.preventDefault()
    if(extend){if(--x<0){x=width.value-1;y--}}
    else if(++x>=width.value){x=0;y++}
    focus(y,x)
    return
  case 'Delete':case 'Backspace':
    if(anchor.value){event.preventDefault();clear()}
    return
  default:return
 }
 event.preventDefault()
 focus(y,x,extend)
}
function reset(){anchor.value=undefined;row.value=0;col.value=0;scroll.value=0;sheet.value?.scrollTo({top:0,left:0})}
defineExpose({reset,focus,range})
</script>
<template>
 <div ref="sheet" dir="ltr" role="grid" :aria-rowcount="rows.length" :aria-colcount="width" data-test-id="data-grid"
   class="min-h-28 min-w-0 flex-1 overflow-auto overscroll-contain rounded-md border border-border bg-panel text-2xs tabular-nums"
   @scroll="scroll=sheet?.scrollTop??0" @keydown="navigate" @paste="paste" @copy="copy">
   <div class="relative" :style="{width:(width*cellWidth+36)+'px',height:(rowHeight*(rows.length+1))+'px'}">
    <div role="row" class="sticky top-0 z-10 flex h-8 select-none">
      <span class="sticky start-0 z-10 w-9 shrink-0 border-e border-b border-border bg-hover"></span>
      <button v-for="i in width" :key="i" role="columnheader" :class="col===i-1?'text-accent':'text-muted'"
        class="flex h-8 shrink-0 items-center justify-center border-e border-b border-border bg-hover font-medium"
        :style="{width:cellWidth+'px'}" type="button" @click="focus(0,i-1)">{{columnName(i-1)}}</button>
    </div>
    <div v-for="y in visible" :key="y" role="row" :aria-rowindex="y+1" class="absolute start-0 flex h-8 w-full"
      :style="{top:rowHeight*(y+1)+'px'}">
      <button type="button" role="rowheader" class="sticky start-0 z-[1] flex h-8 w-9 shrink-0 items-center justify-center border-e border-b border-border bg-hover font-medium"
        :class="row===y?'text-accent':'text-muted'" @click="focus(y,0)">{{y+1}}</button>
      <div v-for="(value,x) in rows[y]" :key="x" role="gridcell" :aria-selected="selected(y,x)"
        class="flex h-8 shrink-0 cursor-cell items-center truncate border-e border-b border-border"
        :class="[active(y,x)?'ring-2 ring-accent ring-inset':selected(y,x)?'bg-accent/10':'hover:bg-hover',bad.has(y+':'+x)?'bg-red-500/10 ring-1 ring-red-500 ring-inset':'',!y?'font-semibold':'']"
        :style="{width:cellWidth+'px'}" :data-cell="name(y,x)" @pointerdown="!active(y,x)&&($event.preventDefault(),focus(y,x,$event.shiftKey))">
        <input v-if="active(y,x)" :aria-label="name(y,x)" :value="value" autocomplete="off" :spellcheck="false"
          class="size-full min-w-0 bg-transparent px-2 outline-none" @input="update"/>
        <span v-else class="truncate px-2" :title="value">{{value}}</span>
      </div>
    </div>
   </div>
 </div>
</template>
