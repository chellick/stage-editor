import * as v from 'valibot'

import type { SceneNode } from '@open-pencil/scene-graph'

type Holder = Pick<SceneNode,'pluginData'>
const ID='stage-slides'
export function containsField(node:Holder,key:string){
  return node.pluginData.some(entry=>entry.pluginId===ID&&entry.key===key)
}
export function readField<T>(node:Holder,key:string,schema:v.GenericSchema<unknown,T>):T|null {
  const entry=node.pluginData.find(row=>row.pluginId===ID&&row.key===key)
  if(!entry||entry.value.length>1_500_000)return null
  const parsed=v.safeParse(v.pipe(v.string(),v.parseJson(),schema),entry.value)
  return parsed.success?parsed.output:null
}
export function withField(node:Holder,key:string,value:unknown):SceneNode['pluginData']{
  const kept=node.pluginData.filter(row=>row.pluginId!==ID||row.key!==key)
  if(value!==null)kept.push({pluginId:ID,key,value:JSON.stringify(value)})
  return kept
}
