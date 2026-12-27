import type {Design,Part} from '@/app/editor/slides/templates/designs'
import {textWith,type DeckTheme} from '@/app/editor/slides/themes/presets'
import {linesOf,type PlanSlide} from './parse'

let ruler:CanvasRenderingContext2D|null
function layoutSize(text:string,width:number,height:number,theme:DeckTheme,id:string,desired:number){
  const level=textWith(theme,id)
  const lines=text.split('\n')
  if(!ruler&&typeof document!=='undefined')ruler=document.createElement('canvas').getContext('2d')
  const measure=ruler
  if(measure)measure.font=(level.italic?'italic ':'')+level.weight+' 60px '+JSON.stringify(level.family)+',Inter,sans-serif'
  const lengths=lines.map(row=>row.split(/\s+/).map(s=>measure?measure.measureText(s).width/60:s.length*.61))
  const fits=(size:number)=>{
    const limit=width/(size*1.05)
    let rows=0
    for(const words of lengths){
      let current=0
      rows++
      for(const token of words){
        if(token>limit)return false
        if(current&&current+.33+token>limit){rows++;current=0}
        current+=token+(current ? .33 : 0)
      }
    }
    return rows*size*Math.max(1.15,level.line/100)<=height*.96
  }
  let size=desired
  while(!fits(size)&&size>16)size=Math.max(16,Math.floor(size*.94))
  return size/level.size
}
function page(n:number){return String(n).padStart(2,'0')}
export function chooseLayout(item:PlanSlide,index:number,count:number){
  const lines=linesOf(item.body)
  if(lines.length>4)return 'list'
  if(item.layout!=='auto')return item.layout
  if(index===0&&lines.length<=1)return 'cover'
  if(!lines.length||index===count-1&&lines.length===1)return 'statement'
  if(lines.length===1)return 'split'
  if(lines.length===3&&index%2===0&&item.body.length<360)return 'process'
  if(lines.length===2&&index%2===1&&item.body.length<360)return 'columns'
  return index%2===1||lines.length>3?'list':'split'
}
/** A plan is materialized through the template pipeline. Each title and point
 * remains selectable, recolorable and bound to the user's theme. */
export function planDesign(item:PlanSlide,index:number,count:number,theme:DeckTheme):Design{
  const parts:Part[]=[]
  const subject=item.title.trim()
  const lines=linesOf(item.body)
  const kind=chooseLayout(item,index,count)
  const design:Design={id:item.id,title:subject,parts,paper:'paper',notes:item.notes}
  const text=(value:string,x:number,y:number,width:number,height:number,style:string,size:number,color='ink',align:'LEFT'|'RIGHT'|'CENTER'='LEFT')=>{
    if(!value)return
    const scale=layoutSize(value,width,height,theme,style,size)
    parts.push({type:'TEXT',value,x,y,width,height,scale,style,align,color})
  }
  const rect=(x:number,y:number,width:number,height:number,color:string,opacity=1,placeholder=false,radius=0)=>{
    parts.push({type:'RECTANGLE',x,y,width,height,color,opacity,placeholder,radius})
  }
  const ellipse=(x:number,y:number,d:number,color:string,opacity=1)=>{
    parts.push({type:'ELLIPSE',x,y,width:d,height:d,radius:0,color,opacity})
  }
  const marker=(n:number,x:number,y:number,size=29)=>{
    text(page(n+1),x,y,84,size*1.85,'h3',size,'accent')
  }
  const footer=()=>{
    rect(120,976,1680,2,'ink',.2)
    rect(120,975,Math.max(28,1680*(index+1)/count),5,'accent')
    text(page(index+1)+'    /    '+page(count),1440,997,360,54,'body3',23,'ink','RIGHT')
  }
  function list(startX:number,startY:number,width:number,height:number,desired:number){
    const total=lines.length
    if(!total)return
    const unit=height/total
    for(const [j,line] of lines.entries()){
      const y=startY+unit*j
      if(j)rect(startX,y-16,width,1.5,'ink',.2)
      marker(j,startX,y+6,Math.min(unit*.32,30))
      text(line,startX+100,y,width-110,unit-28,'body',desired)
    }
  }
  switch(kind){
    case 'cover':{
      const cover=lines.join('  ·  ')
      rect(1214,0,706,1080,'accent')
      // Concentric cut-outs are genuine editable primitives and use two theme colours.
      for(let j=0;j<10;j++){
        const d=842-76*j
        ellipse(1469-d/2,522-d/2,d,j%2?'accent':'paper')
      }
      rect(112,114,124,12,'accent')
      text(subject,112,254,930,458,'title',116)
      text(cover,116,765,904,223,'body',40)
      break
    }
    case 'columns':{
      text(subject,112,102,1695,247,'title',82)
      const n=lines.length||1
      const w=1680/n
      lines.forEach((value,i)=>{
        const x=120+i*w
        if(i)rect(x-34,417,2,468,'ink',.21)
        text(page(i+1),x,406,w-76,166,'title',98,'accent')
        text(value,x,616,w-78,292,'body',44)
      })
      footer()
      break
    }
    case 'split':
    case 'image':{
      if(kind==='image'){
        rect(0,0,803,1080,'subtle',1,true)
        text(subject,900,99,884,280,'title',74)
        list(905,438,878,536,38)
      }else{
        rect(0,0,766,1080,'accent',.12)
        rect(104,127,81,12,'accent')
        text(subject,102,240,570,687,'title',82)
        list(879,178,916,742,44)
      }
      break
    }
    case 'process':{
      text(subject,115,103,1685,245,'title',82)
      const step=1644/Math.max(1,lines.length)
      rect(148,481,step*Math.max(0,lines.length-1),4,'accent')
      lines.forEach((value,i)=>{
        const x=120+i*step
        ellipse(x,455,56,'accent')
        ellipse(x+18,473,20,'paper')
        marker(i,x,588,34)
        text(value,x,672,step-50,254,'body',38)
      })
      footer()
      break
    }
    case 'statement':{
      if(theme.id!=='white'&&theme.id!=='black')rect(0,0,1920,1080,'accent',.09)
      rect(879,164,162,11,'accent')
      text(subject,195,lines.length?296:400,1530,lines.length?347:478,'title',108,'ink','CENTER')
      text(lines.join('  ·  '),253,704,1414,240,'body',45,'ink','CENTER')
      break
    }
    default:{
      text(subject,118,92,1680,202,'title',77)
      list(120,365,1680,579,45)
      footer()
    }
  }
  return design
}
