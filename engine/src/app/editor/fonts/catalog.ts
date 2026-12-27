import * as v from 'valibot'
import {computed,shallowRef} from 'vue'
import {useLocalStorage} from '@vueuse/core'
import base from './pack.json'
import categories from './categories.json'

const smallText=v.pipe(v.string(),v.maxLength(256))
const range=v.tuple([v.number(),v.number()])
const offlineFile=v.object({
  path:v.pipe(v.string(),v.regex(/^\/stage-fonts\/\d{1,5}\.ttf$/)),
  style:smallText,postscript:smallText,weight:v.number(),italic:v.boolean(),
  weightAxis:v.nullable(range),normalWidth:v.boolean(),
  size:v.pipe(v.number(),v.integer(),v.minValue(1),v.maxValue(67108864))
})
const family=v.object({family:smallText,category:smallText,cyrillic:v.boolean(),
  files:v.pipe(v.array(offlineFile),v.minLength(1),v.maxLength(128))})
const catalog=v.pipe(v.string(),v.maxLength(10000000),v.parseJson(),v.array(family),v.maxLength(10000))
export type OfflineFamily = Omit<v.InferOutput<typeof family>,'files'> & {
  files:Array<Omit<v.InferOutput<typeof offlineFile>,'weightAxis'|'normalWidth'> & {
    weightAxis:number[]|null;normalWidth?:boolean
  }>
}
const groups:Record<string,string>=categories
const basics:OfflineFamily[]=base.map(row=>({...row,category:groups[row.family]??'other'}))
export const offlinePack=shallowRef<OfflineFamily[]>(basics)
export const byFamily=computed(()=>new Map(offlinePack.value.map(row=>[row.family,row])))
const favoriteNames=useLocalStorage<string[]>('stage:favorite-fonts',[])
const recentNames=useLocalStorage<string[]>('stage:recent-fonts',[])
export const favorites=computed(()=>new Set(favoriteNames.value))
export const recent=computed(()=>new Map(recentNames.value.map((name,i)=>[name,i])))
export function toggleFavorite(name:string){
  favoriteNames.value=favorites.value.has(name)?favoriteNames.value.filter(x=>x!==name):[name,...favoriteNames.value].slice(0,512)
}
export function remember(name:string){
  recentNames.value=[name,...recentNames.value.filter(x=>x!==name)].slice(0,32)
}

/** The desktop catalog contains only names and metrics. The renderer never
 * fetches font bytes until they are used in a document or a visible preview. */
export async function expandCatalog(){
  if(globalThis.location?.protocol!=='stage:')return []
  const result=await fetch('/stage-fonts/catalog.json')
  if(!result.ok)throw Error('Missing Stage font catalog')
  const parsed=v.parse(catalog,await result.text())
  if(parsed.length)offlinePack.value=[...basics,...parsed].sort((a,b)=>a.family.localeCompare(b.family,'en'))
  return parsed
}
