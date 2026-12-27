import * as v from 'valibot'

import type { SceneGraph,SceneNode } from '@open-pencil/scene-graph'
import {colorToFill,readableForeground} from '@open-pencil/scene-graph/color'
import {OPEN_PENCIL_PLUGIN_DATA,hasPluginData,readPluginData,withPluginData} from '@open-pencil/scene-graph/plugin-data'
import {tableSchema,type SlideTable} from '@open-pencil/scene-graph/slides'

const table=OPEN_PENCIL_PLUGIN_DATA.slideTable
const cell=OPEN_PENCIL_PLUGIN_DATA.slideTableCell
export function readTable(node:SceneNode):SlideTable|null{
  return node.type==='FRAME'?readPluginData(node.pluginData,table)??null:null
}
export function isTableCell(node:SceneNode){return hasPluginData(node.pluginData,cell)}
export function cellTag(name:string){return withPluginData([],cell,name)}

export function tagTable(graph:SceneGraph,frame:SceneNode,data:SlideTable){
  graph.updateNode(frame.id,{pluginData:withPluginData(frame.pluginData,table,data)})
}
export function detachTable(graph:SceneGraph,frame:SceneNode){
  if(!readTable(frame))return
  graph.updateNode(frame.id,{pluginData:withPluginData(frame.pluginData,table,undefined)})
  for(const node of graph.getChildren(frame.id)){
    if(isTableCell(node))graph.updateNode(node.id,{pluginData:withPluginData(node.pluginData,cell,undefined),locked:false})
  }
}
function distribution(values:number[]|undefined,count:number,total:number){
  const fractions=values??Array.from({length:count},()=>1)
  const sum=fractions.reduce((a,b)=>a+b,0)
  return fractions.map(value=>value*total/sum)
}
function offsets(values:number[]){
  const result=[0]
  for(const n of values)result.push(result[result.length-1]+n)
  return result
}
function bodyAlign(data:SlideTable,c:number){
  if(data.align!=='auto')return data.align
  const values=data.rows.slice(data.header?1:0).map(row=>row[c].trim()).filter(Boolean)
  const numeric=values.length>0&&values.every(value=>/^[+−-]?[\d\s,.]+(?:\s*[%₽$€£×x])?$/u.test(value))
  return numeric?'right':'left'
}

/** The drawing, spreadsheet-style editor, and PowerPoint writer use the same grid. */
export function tableBoxes(data:SlideTable,frame:Pick<SceneNode,'width'|'height'>){
  const columns=data.rows[0].length
  const widths=distribution(data.widths,columns,frame.width)
  const heights=distribution(data.heights,data.rows.length,frame.height)
  const left=offsets(widths),top=offsets(heights)
  const alignments=widths.map((_,col)=>bodyAlign(data,col))
  const covered=new Set<string>()
  const rows=data.rows.map((row,y)=>row.flatMap((text,x)=>{
    const key=y+':'+x
    if(covered.has(key))return []
    const style=data.cells?.[key]
    const rowSpan=style?.rowSpan??1,colSpan=style?.colSpan??1
    for(let i=y;i<y+rowSpan;i++)for(let j=x;j<x+colSpan;j++)covered.add(i+':'+j)
    const width=left[x+colSpan]-left[x]
    const height=top[y+rowSpan]-top[y]
    const header=data.header&&y===0
    const stripe=data.banded&&(y+(data.header?1:0))%2===1
    const fill=style?.fill??(header?data.color:stripe?'#F3F4F7':'#FFFFFF')
    const ink=style?.ink??(readableForeground(colorToFill(fill).color).r>.5?'#FFFFFF':'#1C1D22')
    const size=Math.max(1,Math.min(style?.size??data.fontSize,height*.66))
    const align=style?.align??alignments[x]
    return [{text,key,width,height,x:left[x],y:top[y],rowSpan,colSpan,fill,ink,size,align,
      bold:style?.bold??header,font:style?.font??'Inter',margin:Math.min(style?.margin??Math.min(size*.72,width*.12),width*.49),
      border:style?.border??'#D9DDE5',line:style?.line??Math.max(.5,size/28)}]
  }))
  return {rows,widths,heights}
}

export function renderTable(graph:SceneGraph,frame:SceneNode,input:SlideTable){
  if(frame.type!=='FRAME')throw Error('A table needs a frame')
  const data=v.parse(tableSchema,input)
  for(const node of graph.getChildren(frame.id))if(isTableCell(node))graph.deleteNode(node.id)
  const annotations=graph.getChildren(frame.id)
  tagTable(graph,frame,data)
  const fill=(value:string)=>colorToFill(value,graph.documentColorSpace)
  const box=tableBoxes(data,frame)
  for(const row of box.rows)for(const part of row){
    const {x,y,width,height}=part
    const node=graph.createNode('FRAME',frame.id,{
      name:'Cell '+part.key,x,y,width,height,clipsContent:true,locked:true,
      horizontalConstraint:'SCALE',verticalConstraint:'SCALE',
      pluginData:cellTag(part.key),fills:[fill(part.fill)],
      strokes:data.lines==='all'?[{...fill(part.border),weight:part.line,align:'INSIDE'}]:[]
    })
    if(part.text){
      graph.createNode('TEXT',node.id,{
        name:part.text.slice(0,120),text:part.text,x:part.margin,y:0,
        width:Math.max(.01,width-2*part.margin),height,fontFamily:part.font,fontSize:part.size,
        fontWeight:part.bold?700:400,fills:[fill(part.ink)],textAutoResize:'NONE',
        horizontalConstraint:'STRETCH',verticalConstraint:'STRETCH',
        textAlignVertical:'CENTER',textAlignHorizontal:part.align==='right'?'RIGHT':part.align==='center'?'CENTER':'LEFT',
        maxLines:Math.max(1,Math.floor(height/(part.size*1.22))),textTruncation:'ENDING'
      })
    }
    if(data.lines==='rows'){
      graph.createNode('RECTANGLE',node.id,{name:'Rule',x:0,y:height-part.line,width,height:part.line,
        horizontalConstraint:'STRETCH',verticalConstraint:'MAX',fills:[fill(part.border)]})
    }
  }
  for(const node of annotations)graph.insertChildAt(node.id,frame.id,frame.childIds.length)
}
