import {computed,ref,shallowRef} from 'vue'
import type {DataSheet} from '@open-pencil/core/io/tabular'
import type {SlideTable,TableCellStyle} from '@open-pencil/scene-graph/slides'
import {useMessages} from '@open-pencil/vue/i18n'
import {asBlock,seriesColor,type GridDraft} from './model'
import {rangeLabel,readRange,withinLimits} from './ranges'

export type CellRegion={x0:number;x1:number;y0:number;y1:number}
export function useDataDraft(source:GridDraft){
  const t=useMessages('slideData')
  const current=shallowRef(source)
  const past=shallowRef<GridDraft[]>([])
  const future=shallowRef<GridDraft[]>([])
  const previous=ref('')
  const problem=ref('')
  const row=ref(0),col=ref(0)
  const sheets=shallowRef<DataSheet[]>([])
  const sheetIndex=ref(0),range=ref('')
  const sheet=computed(()=>sheets.value[sheetIndex.value])
  const result=computed(()=>asBlock(current.value))
  const rows=computed(()=>current.value.rows)
  const table=computed(()=>current.value.table)
  const merged=computed(()=>Object.values(table.value.cells??{}).some(c=>(c.colSpan??1)>1||(c.rowSpan??1)>1))
  const isTable=computed(()=>current.value.kind==='table')
  const shape=computed(()=>({h:rows.value.length,w:rows.value[0].length}))
  const error=computed(()=>problem.value||result.value.error)
  function apply(next:GridDraft){
    current.value=next
    row.value=Math.max(0,Math.min(row.value,shape.value.h-1))
    col.value=Math.max(0,Math.min(col.value,shape.value.w-1))
    problem.value=''
  }
  function change(part:Partial<GridDraft>,key=''){
    if(!key||key!==previous.value)past.value=[...past.value.slice(-49),current.value]
    previous.value=key
    future.value=[]
    apply({...current.value,...part})
  }
  function undo(){
    const next=past.value.at(-1)
    if(!next)return
    future.value=[...future.value,current.value]
    past.value=past.value.slice(0,-1)
    apply(next)
    previous.value=''
  }
  function redo(){
    const next=future.value.at(-1)
    if(!next)return
    past.value=[...past.value,current.value]
    future.value=future.value.slice(0,-1)
    apply(next)
    previous.value=''
  }
  function resize(values:string[][],key='',also:Partial<GridDraft>={},reset=false){
    if(!values.length||!values[0]?.length||!withinLimits(values.length,values[0].length)){
      problem.value=t.value.format
      return
    }
    const different=values.length!==shape.value.h||values[0].length!==shape.value.w
    if(!reset&&different&&merged.value){problem.value=t.value.merged;return}
    const settings=different||reset?{...table.value,cells:undefined,widths:undefined,heights:undefined}:table.value
    change({rows:values,table:settings,...also},key)
  }
  function style(changes:Partial<SlideTable>){
    const settings={...table.value,...changes}
    if(table.value.cells){
      const cells:Record<string,TableCellStyle>={}
      for(const [key,original] of Object.entries(table.value.cells)){
        const cell={...original}
        if(('color' in changes||'header' in changes)&&key.startsWith('0:')){
          delete cell.fill
          delete cell.ink
          delete cell.bold
        }
        if('banded' in changes&&!key.startsWith('0:'))delete cell.fill
        if('align' in changes)delete cell.align
        if('fontSize' in changes)delete cell.size
        cells[key]=cell
      }
      settings.cells=cells
    }
    change({table:settings})
  }
  function tint(index:number,color:string){
    const colors=current.value.colors.slice()
    colors[index]=color
    change({colors})
  }
  function swap(){
    if(merged.value){problem.value=t.value.merged;return}
    resize(rows.value[0].map((_,x)=>rows.value.map(r=>r[x])),'',{},true)
  }
  function editGrid(axis:'row'|'column',action:'add'|'remove'|'previous'|'next'){
    const vertical=axis==='row',position=vertical?row:col
    const n=vertical?shape.value.h:shape.value.w
    const at=position.value
    const index=action==='add'?n:action==='remove'?Math.min(n-2,at):action==='previous'?at-1:at+1
    if(index<0||(index>=n&&action!=='add')||merged.value)return
    function modify<T>(data:T[],value:T){
      const next=[...data]
      if(action==='add')next.push(value)
      else if(action==='remove')next.splice(at,1)
      else [next[index],next[at]]=[next[at],next[index]]
      return next
    }
    const newRow=Array.from({length:shape.value.w},(_,x)=>isTable.value?'':x===0?'Q'+n:'0')
    const values=vertical?modify(rows.value,newRow):rows.value.map((r,y)=>modify(r,isTable.value?'':y===0?t.value.data+' '+n:'0'))
    const colors=vertical?current.value.colors:modify(Array.from({length:n},(_,i)=>i===0?'':seriesColor(current.value.colors,i-1)),seriesColor(current.value.colors,n-1)).slice(1)
    const clean=Array.from({length:values[0].length-1},(_,i)=>colors[i]||seriesColor([],i))
    if(!withinLimits(values.length,values[0].length)){problem.value=t.value.format;return}
    resize(values,'',{colors:clean},true)
    position.value=index
  }
  function merge(region:CellRegion){
    const {x0,y0,x1,y1}=region
    if(x1===x0&&y1===y0)return
    if(x1>=shape.value.w||y1>=shape.value.h)return
    const cells={...table.value.cells}
    for(let i=y0;i<=y1;i++)for(let j=x0;j<=x1;j++)delete cells[i+':'+j]
    cells[y0+':'+x0]={...table.value.cells?.[y0+':'+x0],rowSpan:y1-y0+1,colSpan:x1-x0+1}
    change({table:{...table.value,cells}})
    row.value=y0;col.value=x0
  }
  function unmerge(){
    const cells:Record<string,TableCellStyle>={}
    for(const [key,value] of Object.entries(table.value.cells??{})){
      const {colSpan:_c,rowSpan:_r,...rest}=value
      if(Object.keys(rest).length)cells[key]=rest
    }
    change({table:{...table.value,cells}})
  }
  function importRange(){
    const values=sheet.value&&readRange(sheet.value,range.value)
    if(!values){problem.value=t.value.sheetError;return false}
    resize(values,'',{},true)
    return true
  }
  function pickSheet(index:number){
    sheetIndex.value=index
    if(!sheet.value)return
    range.value=rangeLabel(sheet.value)
    importRange()
  }
  return {current,rows,table,merged,isTable,shape,row,col,sheets,sheet,sheetIndex,range,problem,result,error,undo,redo,past,future,change,
    resize,style,tint,swap,editGrid,merge,unmerge,pickSheet,importRange}
}
