import * as v from 'valibot'
import {create} from 'qrcode'
import type {SceneNode} from '@open-pencil/scene-graph'
import {colorToFill} from '@open-pencil/scene-graph/color'
import {defaultMeshGradient,withMeshPointAt,type MeshGradient} from '@open-pencil/scene-graph/mesh'
import {downloadBlob} from '@/app/document/io/browser'
import {pickBrowserSaveFile} from '@/app/document/io/capability'
import {readField} from '@/app/editor/slides/metadata'

const hex=v.pipe(v.string(),v.regex(/^#[0-9a-f]{6}$/i))
function whole(min:number,max:number){return v.pipe(v.number(),v.integer(),v.minValue(min),v.maxValue(max))}
export const levels=['L','M','Q','H'] as const
export const motifs=['dots','waves','grid','lines','plus','squares'] as const
export const seeds=['aurora','sun','inkMesh','candy'] as const
export type Seed=typeof seeds[number]
export const artKey='generated-graphic-v1'
export const settings=v.variant('type',[
  v.object({type:v.literal('tex'),ink:hex,size:whole(8,400),display:v.boolean(),text:v.pipe(v.string(),v.maxLength(6000)),placedWidth:v.optional(v.pipe(v.number(),v.minValue(0)))}),
  v.object({type:v.literal('qr'),ink:hex,paper:hex,pad:whole(4,12),level:v.picklist(levels),side:whole(128,1600),text:v.pipe(v.string(),v.maxLength(1024))}),
  v.object({type:v.literal('pattern'),ink:hex,paper:hex,transparent:v.boolean(),motif:v.picklist(motifs),density:whole(3,36),weight:whole(1,44)})
])
export type Generated=v.InferOutput<typeof settings>
export type TexOptions=Extract<Generated,{type:'tex'}>
export function startTex(slide?:SceneNode):TexOptions{
  const c=slide?.fills.find(f=>f.visible&&f.type==='SOLID')?.color
  const dark=c&&.2126*c.r+.7152*c.g+.0722*c.b<.5
  return {type:'tex',text:String.raw`\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}`,ink:dark?'#FFFFFF':'#17171C',size:64,display:true}
}
type QR=Extract<Generated,{type:'qr'}>
type Pattern=Extract<Generated,{type:'pattern'}>
export type Art={svg:string;w:number;h:number;count:number}
export function readGenerated(node?:SceneNode){return node&&readField(node,artKey,settings)}
export function startQR():QR{return {type:'qr',ink:'#17171C',paper:'#FFFFFF',pad:4,side:360,level:'M',text:''}}
export function startPattern():Pattern{return {type:'pattern',ink:'#2D3CFF',paper:'#E7ECFF',transparent:false,density:19,motif:'dots',weight:18}}

function markup(w:number,h:number,body:string):Art{
  return {svg:'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'">'+body+'</svg>',w,h,count:body.match(/<path/g)?.length??0}
}
function path(ink:string,d:string,weight?:number){
  const paint=weight?'fill="none" stroke="'+ink+'" stroke-width="'+weight+'"':'fill="'+ink+'"'
  return '<path '+paint+' d="'+d+'"/>'
}
function block(x:number,y:number,n:number,h=n){return 'M'+x+' '+y+'h'+n+'v'+h+'h-'+n+'Z'}
function qrCode(f:QR):Art{
 const {modules}=create(f.text,{errorCorrectionLevel:f.level})
 const {size}=modules
 const n=size+f.pad*2
 let d=''
 for(let y=0;y<size;y++){
   let x=0
   while(x<size){
     if(!modules.get(y,x)){x++;continue}
     const start=x
     while(x<size&&modules.get(y,x))x++
     d+=block(start+f.pad,y+f.pad,x-start,1)
   }
 }
 // The background is an independent vector whose bounds include the quiet zone.
 return markup(n,n,path(f.paper,block(0,0,n))+path(f.ink,d))
}
export function contrast(a:string,b:string){
 const brightness=(hex:string)=>{
   const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
   return .2126*r+.7152*g+.0722*b
 }
 return (brightness(b)+.05)/(brightness(a)+.05)
}
function pattern(f:Pattern,ratio:number):Art{
 const w=f.density*100,h=Math.round(w/ratio)
 let d=''
 const r=f.weight
 const fill=f.motif==='squares'||f.motif==='dots'
 for(let y=0;y<h+100;y+=100){
   if(f.motif==='grid'){d+='M0 '+y+'H'+w;continue}
   if(f.motif==='waves'){
     d+='M0 '+y
     for(let x=0;x<w;x+=100)d+='q25 -44 50 0t50 0'
     continue
   }
   if(f.motif==='lines')continue
   for(let x=0;x<w;x+=100){
      if(f.motif==='squares'&&(x+y)%200===0)d+=block(x,y,100)
      if(f.motif==='plus')d+='M'+(x+20)+' '+(y+50)+'h60m-30 -30v60'
      if(f.motif==='dots')d+='M'+(x+50-r)+' '+(y+50)+'a'+r+' '+r+' 0 1 0 '+2*r+' 0a'+r+' '+r+' 0 1 0 -'+2*r+' 0Z'
   }
 }
 if(f.motif==='grid')for(let x=0;x<=w;x+=100)d+='M'+x+' 0V'+h
 if(f.motif==='lines')for(let x=0;x<w+h+100;x+=100)d+='M'+x+' 0l-'+h+' '+h
 return markup(w,h,(f.transparent?'':path(f.paper,block(0,0,w,h)))+path(f.ink,d,fill?undefined:r))
}
export function generate(value:Generated,ratio:number):Art|null{
 const parsed=v.safeParse(settings,value)
 if(!parsed.success||parsed.output.type==='tex')return null
 try{
  return parsed.output.type==='qr'?qrCode(parsed.output):pattern(parsed.output,Math.min(4,Math.max(.5,ratio)))
 }catch{return null}
}

export function startMesh(name:Seed):MeshGradient{
 const palettes={
   aurora:'10256B 31B8DA 89F0BE 4337EC 797CFA D6FFB5 120C58 775FF2 F4C8EB',
   sun:'30105E 8449B3 FEBCC8 4B2D81 FE5A5A FFA143 BF3F60 FFAF59 FFF1B3',
   inkMesh:'04080F 0D1C2A 243950 091322 293D57 668FA6 01050E 060D1B 161532',
   candy:'FE9AF5 FFE2D9 AAB4FF FC394F FFC569 66CAF3 FF9851 F9A4DA 6655EE'
 }
 const colors=palettes[name].split(' ').map(value=>colorToFill('#'+value,'srgb').color)
 let mesh={...defaultMeshGradient(),colors}
 mesh=withMeshPointAt(mesh,4,{x:.61,y:.43})
 return withMeshPointAt(mesh,1,{x:.34,y:0})
}
export async function saveSVG(art:Art,name:string){
 const suggestedName=name+'.svg',bytes=new TextEncoder().encode(art.svg)
 const file=await pickBrowserSaveFile({suggestedName})
 if(!file){downloadBlob(bytes,suggestedName,'image/svg+xml');return}
 const out=await file.createWritable()
 try{await out.write(bytes);await out.close()}
 catch(error){await out.abort().catch(()=>{});throw error}
}
