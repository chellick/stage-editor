import type {SlideTable} from '@open-pencil/scene-graph/slides'
import type {ChartData} from '@open-pencil/core/io'
import {messageStores} from '@open-pencil/vue/i18n'
import {basicThemes,palette,textWith,themeLabel,type DeckTheme} from '@/app/editor/slides/themes/presets'

import {essentials} from './essentials'
import {editions} from './editions'
import type {Photograph} from './editions/photographs'

type Box={x:number;y:number;width:number;height:number}
type Aligned='LEFT'|'CENTER'|'RIGHT'
type Tint={color:string;opacity?:number}
type Text=Box&Tint&{type:'TEXT';value:string;style:string;align:Aligned;scale:number}
type Shape=Box&Tint&{type:'RECTANGLE'|'ELLIPSE';radius:number;placeholder?:boolean;image?:Photograph}
type Stack=Box&{type:'STACK';layers:Text[];gap:number}
type Chart=Box&{type:'CHART';chart:ChartData}
type Table=Box&{type:'TABLE';table:SlideTable}
export type Part=Text|Shape|Stack|Chart|Table
export interface Design{id:string;title:string;parts:Part[];paper:string;notes?:string}
type Section='layouts'|'basic'|'vibes'|'product'|'research'|'brand'|'pitches'|'how'|'education'
export type Collection={id:string;group:Section;name:string;title:string;tag:string;variant:number;compose?:(theme:DeckTheme)=>Design[]}

export function collections():Collection[]{
  const t=messageStores.gallery.get()
  const labels=messageStores.slideTheme.get()
  return [
    ...basicThemes.map((theme):Collection=>({
      id:theme.id,name:themeLabel(theme,labels),title:t.title,group:'basic',tag:'',variant:0
    })),
    {id:'light',name:labels.light,title:t.title,group:'basic',tag:'',variant:0},
    {id:'dark',name:labels.dark,title:t.title,group:'basic',tag:'',variant:0},
    ...editions(),
    {id:'tangerine',name:'Tangerine',title:'Tangerine',group:'vibes',tag:'CREATIVE STUDIO',variant:1},
    {id:'muse',name:'Muse',title:'Muse',group:'vibes',tag:'Art direction',variant:2},
    {id:'mono',name:'Monochrome',title:'Form & Field',group:'product',tag:'DESIGN SYSTEM   /   01',variant:3},
    {id:'volt',name:'Spectrum',title:'Spectrum',group:'product',tag:'Product launch',variant:4},
    {id:'atlas',name:'Atlas',title:'Atlas',group:'research',tag:'Research notes',variant:5},
    {id:'field',name:'Field notes',title:'Field notes',group:'research',tag:'OBSERVATIONS    /    01',variant:6},
    {id:'cobalt',name:'Cobalt',title:'Cobalt',group:'brand',tag:'Brand guidelines',variant:7},
    {id:'terra',name:'Terra',title:'Terra',group:'brand',tag:'COLLECTION    01',variant:8},
    {id:'orbit',name:'Orbit',title:'Orbit',group:'pitches',tag:'Project update',variant:9},
    {id:'prism',name:'Prism',title:'Prism',group:'pitches',tag:'ON STAGE',variant:11},
    {id:'folios',name:'Folio',title:'Folio',group:'education',tag:'Lecture series     /     01',variant:12},
    {id:'studio',name:'Studio',title:'Studio',group:'education',tag:'BRIEFING',variant:13},
    {id:'relay',name:'Relay',title:'Relay',group:'how',tag:'A guided tour',variant:14},
    {id:'contrast',name:labels.contrast,title:'Workshop',group:'how',tag:'A practical guide',variant:10}
  ]
}

export function templates(collection:Collection,theme:DeckTheme){
  const t=messageStores.gallery.get()
  if(collection.compose)return collection.compose(theme)
  const plain=basicThemes.some(item=>item.id===collection.id)
  const entries:Design[]=[]
  let parts:Part[]=[]
  const n=(value:number)=>String(value).padStart(2,'0')
  function save(id:string,title:string,paper='paper'){
    if(plain&&paper==='subtle')paper='paper'
    if(theme.id==='light'&&paper==='subtle'){
      parts.unshift({type:'RECTANGLE',x:0,y:0,width:1920,height:1080,radius:0,color:'subtle',opacity:.18})
      paper='paper'
    }
    entries.push({id,title,parts,paper})
    parts=[]
  }
  function text(value:string,x:number,y:number,width:number,style='body',color='ink',scale=1,align:Aligned='LEFT'):Text{
    const face=textWith(theme,style)
    return {type:'TEXT',value,x,y,width,style,color:theme.id==='light'&&color==='muted'?'mist':color,scale,align,height:face.size*face.line/100*scale}
  }
  function label(...args:Parameters<typeof text>){parts.push(text(...args))}
  function stack(x:number,y:number,width:number,title:string,body:string,style='title',sub='body',gap=24,align:Aligned='LEFT',ink='ink',secondary='ink'){
    const a=text(title,0,0,width,style,ink,1,align)
    const b=text(body,0,a.height+gap,width,sub,secondary,1,align)
    parts.push({type:'STACK',layers:[a,b],gap,x,y,width,height:a.height+b.height+gap})
  }
  function rect(x:number,y:number,width:number,height:number,color='mist',radius=0,opacity=1){
    parts.push({x,y,width,height,color,type:'RECTANGLE',radius,opacity:opacity*(theme.id==='light'&&(color==='mist'||color==='subtle')?.22:1)})
  }
  function picture(x:number,y:number,width:number,height:number,circle=false){
    parts.push({x,y,width,height,color:'mist',placeholder:true,type:circle?'ELLIPSE':'RECTANGLE',radius:circle?0:12})
  }
  function oval(x:number,y:number,width:number,height:number,color='accent',opacity=1){
    parts.push({x,y,width,height,color,type:'ELLIPSE',radius:0,opacity})
  }
  const dot=(cx:number,cy:number,radius:number,color:string,opacity=1)=>oval(cx-radius,cy-radius,radius*2,radius*2,color,opacity)
  function head(value=t.heading){label(value,128,100,1664,'h1')}
  const base=collection.group==='basic'
  function hero(){
    const {title,tag,variant}=collection
    if(!variant){
      if(plain)stack(128,446,1664,title,t.subtitle,'title','body',24,'LEFT','ink','muted')
      else stack(128,446,1200,title,t.subtitle)
      return
    }
    const display=(x:number,y:number,width:number,scale:number,color='ink')=>label(title,x,y,width,'title',color,scale)
    switch(variant){
      case 1:
        for(let i=0;i<6;i++)dot(1300+i*112,540,470-i*25,i%2?'paper':'accent')
        display(112,370,1420,2.1)
        label(tag,128,888,1000,'body3')
        break
      case 2:
        rect(0,0,880,1080,'accent')
        oval(82,80,716,920,'subtle')
        oval(140,126,600,828,'paper')
        oval(220,204,440,672,'ink')
        display(980,275,870,2.45)
        label(tag,996,626,740,'body')
        break
      case 3:
        for(let i=0;i<8;i++)rect(960+i*102,118,74,146+i*90,i===7?'accent':'ink',37)
        display(98,422,1460,1.52,'accent')
        label(tag,112,112,760,'body3')
        break
      case 4:
        for(let i=0;i<5;i++)dot(1470-54*i,568-5*i,543-92*i,i%2?'subtle':'accent')
        display(100,405,1050,1.8)
        label(tag,113,651,875,'body2')
        break
      case 5:
        for(let i=0;i<6;i++)for(let j=0;j<4;j++)dot(1100+i*142,302+j*160,12+9*((i+j)%6),(i+j)%3?'accent':'ink')
        display(108,335,990,2.4)
        label(tag,126,705,800,'h3')
        break
      case 6:
        for(let i=0;i<5;i++){
          const x=1110+i*160
          oval(x,144+i*35,180,628,'subtle')
          oval(x,324-i*18,180,560,'accent',.8)
        }
        display(104,363,1100,1.82)
        label(tag,120,670,900,'body2')
        break
      case 7:
        rect(0,816,1920,264,'accent')
        display(76,176,1780,4)
        label(tag,115,888,1300,'h2','paper')
        dot(1730,185,76,'accent')
        break
      case 8:
        rect(113,108,1694,864,'subtle')
        dot(1390,540,400,'accent')
        dot(1340,504,340,'paper')
        display(200,218,1080,3.2)
        label(tag,225,734,1000,'body2')
        break
      case 9:
        for(let i=0;i<10;i++){
          oval(819+i*30,95+i*28,1028-i*60,890-i*56,i%2?'paper':'accent')
        }
        dot(1365,536,117,'ink')
        display(102,272,968,2.75)
        label(tag,122,698,770,'body')
        break
      case 11:
        for(let i=0;i<7;i++){
          const r=360-i*40
          dot(1304+i*43,242+105*i,r,i%2?'accent':'subtle')
        }
        display(88,354,1160,2.52)
        label(tag,120,908,760,'body')
        break
      case 12:
        for(let i=0;i<9;i++){
          rect(1024+i*81,103+i*31,71,865-i*62,i%4===0?'accent':'ink',36)
        }
        label(tag,122,148,848,'body')
        display(98,378,942,3.54)
        break
      case 13:
        for(let i=0;i<4;i++){
          for(let j=0;j<4;j++)rect(1040+i*192,160+j*192,179,179,(i+j)%3===0?'accent':'subtle',(i+j)%3===0?90:8)
        }
        display(114,366,916,2.82)
        label(tag,126,762,882,'body')
        break
      case 14:
        for(let i=0;i<6;i++){
          rect(920+i*132,178+i*93,546,188,i%2?'ink':'accent',95)
        }
        display(95,308,1060,3.18)
        label(tag,118,754,900,'body')
        break
      default:
        for(let i=0;i<6;i++)rect(1186-(i%2)*198,85+i*155,800,115,i%2?'accent':'ink',58)
        display(94,362,1130,1.82)
        label(tag,109,631,800,'body')
    }
  }
  hero()
  save('cover',t.cover)
  stack(128,436,1664,t.title,t.subtitle,'title','body',24,'CENTER')
  save('centered',t.cover+' · 02')
  if(plain){
    label('01',128,104,300,'body2','muted')
    rect(128,178,1664,2,'accent')
    stack(128,755,1664,t.title,t.subtitle,'title','body',24,'LEFT','ink','muted')
  }else{
    rect(0,0,1920,1080,'accent')
    stack(128,446,1550,t.title,t.subtitle,'title','body',24,'LEFT','paper','paper')
  }
  save('color-title',t.cover+' · 03')
  if(plain)entries.push(...essentials(theme))
  picture(988,0,932,1080)
  stack(128,390,770,t.title,t.subtitle,'title','body2')
  save('image-title',t.textLeft)
  picture(0,0,932,1080)
  stack(1024,390,768,t.title,t.subtitle,'title','body2')
  save('title-image',t.textRight)
  label(t.sectionTitle,128,472,1664,'title')
  save('section',t.section)
  label('01',124,124,1650,'h1','accent')
  label(t.sectionTitle,118,685,1664,'title','ink',1.45)
  save('number-section',t.section+' · 02','subtle')
  label(t.agenda,128,114,795,'title')
  for(let i=0;i<5;i++){
    rect(864,120+157*i,920,2,'muted',0,.38)
    label(n(i+1),865,156+157*i,108,'body2','accent')
    label(t.topic+' '+(i+1),1020,150+157*i,715,'h2')
  }
  save('agenda',t.agenda)
  head()
  label(t.body,128,241,1410)
  save('body',t.text)
  stack(128,361,1480,t.heading,t.body,'h1','body',48)
  save('text-center',t.text+' · 02')
  head()
  for(let i=0;i<4;i++){dot(153,335+154*i,12,'accent');label(t.bodyShort,204,306+154*i,1500,'body')}
  save('bullets',t.summary)
  for(const columns of [2,3,4]){
    head()
    const step=1704/columns
    for(let i=0;i<columns;i++){
      const left=128+step*i
      rect(left,326,step-40,4,'accent')
      label(t.topic+' '+(i+1),left,385,step-40,'h2')
      label(columns===4?t.bodyShort:t.body,left,524,step-62,columns===2?'body':'body2')
    }
    save('columns-'+columns,columns===2?t.two:columns===3?t.three:t.four)
  }
  head(t.comparison)
  for(let i=0;i<2;i++){
    const x=128+852*i
    rect(x,248,812,690,i?'subtle':'mist',26)
    label(i?t.after:t.before,x+56,314,685,'h2')
    label(t.body,x+56,457,676,'body')
  }
  save('comparison',t.comparison)
  head()
  picture(128,230,1664,665)
  label(t.caption,128,932,1664,'body3','muted')
  save('image-caption',t.image)
  picture(0,0,1920,1080)
  save('full-image',t.media)
  head()
  picture(128,226,790,745)
  label(t.idea,1000,345,790,'h2')
  label(t.body,1000,470,760)
  save('image-left',t.textRight+' · 02')
  head()
  picture(1000,226,790,745)
  label(t.idea,128,345,790,'h2')
  label(t.body,128,470,760)
  save('image-right',t.textLeft+' · 02')
  for(const columns of [2,3,4]){
    head()
    const step=1704/columns
    for(let i=0;i<columns;i++){
      const x=128+step*i
      picture(x,245,step-40,columns===2?462:368)
      const y=columns===2?757:669
      label(t.topic+' '+(i+1),x,y,step-42,'h3')
      label(t.bodyShort,x,y+76,step-57,'body3','muted')
    }
    save('images-'+columns,t.image+' × '+columns)
  }
  for(let i=0;i<4;i++)picture(80+(i%2)*900,72+Math.floor(i/2)*489,860,450)
  save('grid',t.grid)
  picture(82,80,1042,920)
  picture(1160,80,678,444)
  picture(1160,556,678,444)
  save('mosaic',t.grid+' · 02')
  label('“',116,120,460,'title','accent',2.2)
  label(t.quote,130,390,1590,'title','ink',.86)
  label(t.speaker,132,818,1350,'body2','muted')
  save('quote',t.quoteName)
  picture(164,274,532,532,true)
  label(t.quote,806,280,935,'h1')
  label(t.speaker,806,731,900,'body2','muted')
  save('speaker',t.quoteName+' · 02','subtle')
  head(t.team)
  for(let i=0;i<4;i++){
    const x=110+430*i
    picture(x+43,275,324,324,true)
    label(t.name,x,692,412,'h3','ink',1,'CENTER')
    label(t.role,x,768,412,'body2','muted',1,'CENTER')
  }
  save('team',t.team)
  label('88%',102,315,944,'title','accent',3.24)
  label(t.metric,1070,365,690,'h1')
  label(t.bodyShort,1070,500,700)
  save('metric',t.big)
  head(t.results)
  for(let i=0;i<3;i++){
    const left=128+i*566
    label(['1.8×','+42%','9/10'][i],left,412,542,'title','accent',1.26)
    label(t.metric,left,621,508,'body')
  }
  save('metrics',t.results)
  for(const kind of ['column','line','donut'] as const){
    head(t.results)
    const chart:ChartData={kind,title:'',labels:['Q1','Q2','Q3','Q4'],series:[{name:t.results,values:[34,64,42,82],color:palette(theme,'accent')}]}
    parts.push({type:'CHART',x:110,y:229,width:1120,height:695,chart})
    label(t.insight,1300,375,500,'h2')
    label(t.bodyShort,1300,508,492,'body2')
    save('chart-'+kind,kind==='column'?t.bar:kind==='line'?t.line:t.pie)
  }
  head(t.results)
  parts.push({type:'TABLE',x:128,y:245,width:1664,height:609,table:{
    rows:[[t.metric,'Q1','Q2','Q3'],...Array.from({length:4},(_,i)=>[t.topic+' '+(i+1),...[1,2,3].map(q=>String((i+1)*q*13+2))])],
    header:true,banded:false,lines:'rows',align:'auto',fontSize:32,color:palette(theme,'subtle')
  }})
  save('table',t.table)
  head(t.time)
  rect(168,482,1580,4,'subtle')
  for(let i=0;i<4;i++){
    const x=150+442*i
    dot(x+22,484,22,'accent')
    label('Q'+(i+1),x,328,320,'h2')
    label(t.topic+' '+(i+1),x,572,330,'h3')
    label(t.bodyShort,x,662,330,'body3','muted')
  }
  save('timeline',t.time)
  head(t.process)
  for(let i=0;i<3;i++){
    const x=128+566*i
    rect(x,220,524,736,i===1?'subtle':'mist',26)
    label(n(i+1),x+42,274,428,'title','accent')
    label([t.problem,t.approach,t.solution][i],x+42,556,428,'h3')
    label(t.bodyShort,x+42,666,418,'body2')
  }
  save('steps',t.steps)
  head(t.next)
  for(let i=0;i<3;i++){
    const y=248+i*234
    dot(206,y+74,70,'subtle')
    label(n(i+1),136,y+41,140,'h2','accent',1,'CENTER')
    stack(354,y+16,1340,[t.idea,t.approach,t.launch][i],t.bodyShort,'h2','body2',12)
  }
  save('next',t.next)
  stack(128,434,1610,t.mission,t.bodyShort,'title','body',44,'CENTER')
  save('mission',t.mission,'subtle')
  if(plain){
    rect(882,338,156,6,'ink')
    stack(128,420,1664,t.activity,t.description,'title','body',36,'CENTER','ink','muted')
    save('activity',t.activity)
  }else{
    stack(128,402,1610,t.activity,t.description,'title','body',36,'CENTER','paper','paper')
    save('activity',t.activity,'accent')
  }
  label(t.qa,128,427,1664,'title','ink',1.52,'CENTER')
  save('questions',t.qa)
  stack(128,430,1520,t.thanks,'hello@example.com','title','body',32)
  save('thanks',t.thanks)
  stack(128,427,1664,t.name,t.role,'h1','body',20)
  rect(975,152,2,780,'accent')
  label(t.contact,1080,424,690,'h2')
  label('hello@example.com',1080,532,686,'body2')
  save('contact',t.contact)
  if(collection.id==='black'){
    // Keep a 16:9 video frame clear of its lower third, or pair two
    // equal-size sources to compare the same shot before and after.
    picture(192,40,1536,864)
    label(t.heading,192,953,1200,'h2')
    label(t.caption,1392,964,336,'body2','muted',1,'RIGHT')
    save('screening',t.screening)
    label(t.heading,96,98,1728,'h1')
    for(const [index,name] of [t.before,t.after].entries()){
      const left=96+896*index
      picture(left,268,832,468)
      label(name,left,788,832,'h3')
      label(t.caption,left,876,832,'body2','muted')
    }
    save('media-pair',t.mediaPair)
  }
  save('blank',t.blank)
  if(base)return entries
  const stories={
    product:['image-right','steps','images-3','comparison','quote','chart-column','metrics','timeline','team'],
    research:['bullets','images-2','quote','chart-donut','chart-line','comparison','metrics','table','timeline'],
    brand:['mission','speaker','full-image','grid','image-caption','mosaic','quote','images-3','contact'],
    vibes:['grid','speaker','quote','images-2','metrics','team','mosaic','mission','contact'],
    pitches:['mission','image-right','chart-column','metrics','steps','timeline','comparison','team','questions'],
    how:['steps','comparison','images-3','bullets','activity','image-right','chart-line','table','questions'],
    education:['body','image-caption','bullets','activity','table','chart-line','comparison','quote','questions'],
    basic:[],layouts:[]
  }
  const story=['cover','agenda','section',...stories[collection.group],'next','thanks']
  return story.flatMap(id=>entries.filter(row=>row.id===id))
}
