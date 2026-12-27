import type { DBSchema } from 'idb'
import {shallowRef} from 'vue'
import * as v from 'valibot'

import type {Editor} from '@open-pencil/core'
import {messageStores} from '@open-pencil/vue/i18n'
import {downloadBlob} from '@/app/document/io/browser'
import {pickBrowserSaveFile} from '@/app/document/io/capability'
import {connectAppDatabase} from '@/app/storage/idb'
import {applyTheme,deckThemes,prepareTheme,slideTheme,type Scope} from './index'
import {freeTheme,templateStyle,type DeckTheme} from './presets'

const revision=v.object({id:v.pipe(v.string(),v.uuid()),number:v.pipe(v.number(),v.safeInteger(),v.minValue(1)),saved:v.number(),theme:templateStyle})
const styleFile=v.pipe(v.string(),v.parseJson(),v.object({format:v.literal('stage-style-v1'),theme:templateStyle}))
export type ThemeRevision=v.InferOutput<typeof revision>

interface Styles extends DBSchema {
  latest:{key:string;value:ThemeRevision}
  versions:{key:[string,number];value:ThemeRevision;indexes:{style:string}}
}
const database=connectAppDatabase<Styles>({
  name:'stage-template-styles',version:1,
  callbacks:{upgrade(db){
    db.createObjectStore('latest',{keyPath:'id'})
    db.createObjectStore('versions',{keyPath:['id','number']}).createIndex('style','id')
  }}
})
export const savedStyles=shallowRef<ThemeRevision[]>([])
let loading:Promise<void>|undefined
let version=0
function checked(items:unknown[]){
  return items.flatMap(item=>{
    const row=v.safeParse(revision,item)
    return row.success?[row.output]:[]
  }).sort((a,b)=>b.saved-a.saved||b.number-a.number)
}
export async function loadStyles(force=false){
  if(!force&&loading)return loading
  const serial=++version
  loading=database.open().then(db=>db.getAll('latest')).then(records=>{
    if(serial===version)savedStyles.value=checked(records)
  }).catch((cause:unknown)=>{
    if(serial===version)loading=undefined
    throw cause
  })
  return loading
}
export async function styleVersions(id:string){
  return checked(await (await database.open()).getAllFromIndex('versions','style',id))
}
function scrub(source:DeckTheme,id:string){
  const copy=freeTheme(v.parse(templateStyle,source),'library-'+id)
  const name=copy.name.trim()
  const valid=(items:Array<{id:string;name:string}>)=>items.every(row=>row.id.trim()&&row.name.trim())&&new Set(items.map(item=>item.id)).size===items.length
  if(!name||!copy.styles.every(s=>s.family.trim())||!valid(copy.styles)||!valid(copy.paints))throw Error(messageStores.slideLibrary.get().format)
  return {...copy,name}
}

/** An imported style never claims the identity of an existing local style, or
 * imports the source file's style IDs and variable bindings. */
export async function publishStyle(source:DeckTheme,previous?:ThemeRevision){
  const id=previous?.id??crypto.randomUUID()
  const next=v.parse(revision,{id,number:(previous?.number??0)+1,saved:Date.now(),theme:scrub(source,id)})
  const db=await database.open()
  const tx=db.transaction(['latest','versions'],'readwrite')
  const store=tx.objectStore('latest')
  const active=await store.get(id)
  if(previous?.number!==active?.number){
    await tx.done
    await loadStyles(true)
    throw Error(messageStores.slideLibrary.get().clash)
  }
  await Promise.all([store.put(next),tx.objectStore('versions').add(next),tx.done])
  await loadStyles(true)
  return next
}
export async function removeStyle(row:ThemeRevision){
  const db=await database.open()
  const tx=db.transaction(['latest','versions'],'readwrite')
  const active=await tx.objectStore('latest').get(row.id)
  if(row.number!==active?.number){
    await tx.done
    await loadStyles(true)
    throw Error(messageStores.slideLibrary.get().clash)
  }
  await Promise.all([tx.objectStore('latest').delete(row.id),
    tx.objectStore('versions').delete(IDBKeyRange.bound([row.id,0],[row.id,Number.MAX_SAFE_INTEGER])),tx.done])
  await loadStyles(true)
}
export function attachStyle(row:ThemeRevision,bound?:DeckTheme):DeckTheme{
  const fresh=row.theme
  return {...fresh,id:bound?.id??fresh.id,collection:bound?.collection,library:row.id,revision:row.number,
    paints:fresh.paints.map(p=>({...p,ref:bound?.paints.find(old=>old.id===p.id)?.ref})),
    styles:fresh.styles.map(s=>({...s,ref:bound?.styles.find(old=>old.id===s.id)?.ref}))}
}
export async function useSavedStyle(editor:Editor,id:string,row:ThemeRevision,scope:Scope,linkSource=false){
  const graph=editor.graph
  const page=editor.state.currentPageId
  const source=graph.getNode(id)
  if(!source||source.type!=='SLIDE')return
  const before=slideTheme(graph,source)
  const held=linkSource?before:[...deckThemes(editor).values()].find(theme=>theme.library===row.id)
  if(scope==='linked'&&!linkSource&&held?.id!==before.id)return
  const next=attachStyle(row,held)
  await prepareTheme(next)
  if(editor.graph!==graph||page!==editor.state.currentPageId||editor.state.presentation||graph.getNode(id)!==source)return
  applyTheme(editor,id,next,scope)
}
export async function exportStyle(row:ThemeRevision){
  const name=row.theme.name.replace(/[^\p{L}\p{N}_. -]/gu,'-')+'.style.json'
  const bytes=new TextEncoder().encode(JSON.stringify({format:'stage-style-v1',theme:row.theme},null,2))
  const file=await pickBrowserSaveFile({suggestedName:name})
  if(!file){downloadBlob(bytes,name,'application/json');return}
  const out=await file.createWritable()
  try{await out.write(bytes);await out.close()}
  catch(error){await out.abort().catch(()=>{});throw error}
}
export async function importStyle(file:File){
  const fault=messageStores.slideLibrary.get().format
  if(!file.size||file.size>512*1024)throw Error(fault)
  const data=v.safeParse(styleFile,await file.text())
  if(!data.success)throw Error(fault)
  return publishStyle(data.output.theme)
}

function clean(value:number){
  return Math.round(value*1000)/1000
}
export function styleChanges(before:DeckTheme,after:DeckTheme){
  function describe(row:DeckTheme['styles'][number]){
    return [row.family,row.weight+(row.italic?'i':''),clean(row.size)+'px',row.autoLine?'Auto':clean(row.line)+'%',clean(row.tracking)+'%'].join(' · ')
  }
  function paint(row:DeckTheme['paints'][number]){
    const alpha=clean(row.alpha??1)
    return row.hex.toUpperCase()+(alpha===1?'':' '+clean(alpha*100)+'%')
  }
  function compare<T extends {id:string;name:string}>(left:T[],right:T[],print:(item:T)=>string){
    const from=new Map(left.map(item=>[item.id,item]))
    const to=new Map(right.map(item=>[item.id,item]))
    return Array.from(new Set([...from.keys(),...to.keys()])).flatMap(id=>{
      const a=from.get(id), b=to.get(id)
      const prev=a?print(a):'—', next=b?print(b):'—'
      if(prev===next&&a?.name===b?.name)return []
      return [{name:b?.name??a?.name??id,prev:a&&a.name!==b?.name?a.name+' · '+prev:prev,next}]
    })
  }
  return [
    ...(before.name===after.name?[]:[{name:messageStores.slideLibrary.get().name,prev:before.name,next:after.name}]),
    ...compare(before.paints,after.paints,paint),...compare(before.styles,after.styles,describe)
  ]
}
