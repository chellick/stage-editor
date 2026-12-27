import {clamp} from 'es-toolkit/math'
import type {Effect} from '@open-pencil/scene-graph'

// Values measured using Slides, then switching to Design to inspect the individual effects.
// In Slides the intensity control is 25% at the default, independent of each component's alpha.
const presets={
 low:[[5,7,.10]],
 medium:[[4,6,.04],[10,18,.05],[18,56,.10]],
 high:[[5,8,.05],[12,40,.07],[26,80,.16]]
} as const
export type Shade='none'|keyof typeof presets
export type Border='none'|'solid'|'dashed'|'dotted'
export const borderWidths=[0,2,4,8,16,24]

export function dashPattern(mode:Border):number[]{
  if(mode==='dotted')return [8,10]
  if(mode==='dashed')return [20,24]
  return []
}
export function identifyBorder(pattern:readonly number[]):Border{
  if(!pattern.length)return 'solid'
  return pattern[0]<=10?'dotted':'dashed'
}

function drop(e:Effect){return e.type==='DROP_SHADOW'&&e.visible}
export function identifyShade(effects:readonly Effect[]):Shade{
  const shadows=effects.filter(drop)
  if(!shadows.length)return 'none'
  const max=Math.max(...shadows.map(e=>e.radius))
  if(shadows.length>1)return max>60?'high':'medium'
  return max<=8?'low':max<=24?'medium':'high'
}
export function shadeStrength(effects:readonly Effect[]){
  const mode=identifyShade(effects)
  if(mode==='none')return 25
  const rows=presets[mode]
  const bottom=effects.filter(drop).at(-1)
  if(!bottom)return 25
  const [y,blur,a]=rows[rows.length-1]
  if(bottom.offset.y!==y||bottom.radius!==blur)return Math.round(bottom.color.a*100)
  return Math.round(clamp(25*bottom.color.a/a,0,100))
}
export function applyShade(effects:readonly Effect[],mode:Shade,strength=25){
 const next=effects.filter(e=>!drop(e))
 if(mode!=='none'){
   for(const [y,radius,a] of presets[mode]){
     next.push({type:'DROP_SHADOW',color:{r:0,g:0,b:0,a:a*clamp(strength,0,100)/25},
       offset:{x:0,y},radius,spread:0,visible:true,blendMode:'NORMAL'})
   }
 }
 return next
}
export function scaleShade(effects:readonly Effect[],strength:number){
  const before=shadeStrength(effects)
  const fraction=clamp(strength,0,100)/100
  if(!before)return applyShade(effects,identifyShade(effects),strength)
  return effects.map(effect=>drop(effect)?{...effect,color:{...effect.color,
    a:clamp(effect.color.a*fraction*100/before,0,1)}}:effect)
}
