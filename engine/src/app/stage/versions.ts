import type { DBSchema } from 'idb'
import * as v from 'valibot'

import { exportFigFileStream } from '@open-pencil/core/io/formats/fig'
import { slideRows } from '@open-pencil/scene-graph/slides'
import { messageStores } from '@open-pencil/vue/i18n'

import { downloadBlob } from '@/app/document/io/browser'
import { readFigDocument } from '@/app/document/io/fig'
import { applyImportedDocument } from '@/app/document/io/imported-document'
import { documentFileName } from '@/app/document/io/names'
import type { EditorStore } from '@/app/editor/session'
import { drawPreview } from '@/app/stage/covers'
import { chooseLocalFile } from '@/app/stage/files'
import { localHistoryKeys,stageHost } from '@/app/stage/host'
import { connectAppDatabase } from '@/app/storage/idb'
import { openFileInNewTab } from '@/app/tabs'

const labels=()=>messageStores.versions.get()
const detailsSchema=v.object({
  name:v.pipe(v.string(),v.trim(),v.minLength(1),v.maxLength(160)),
  description:v.pipe(v.string(),v.trim(),v.maxLength(2400))
})
export type VersionDetails=v.InferOutput<typeof detailsSchema>
export interface StageVersion extends VersionDetails{
  id:string
  scope:string
  saved:number
  automatic:boolean
  slides:number
  document:string
  size:number
  parts:string[]
}
interface Versions extends DBSchema{
  history:{key:string;value:StageVersion}
  chunks:{key:string;value:Blob}
  cover:{key:string;value:Blob}
}
const database=connectAppDatabase<Versions>({
  name:'stage-slide-versions',version:1,
  callbacks:{upgrade(db){
    db.createObjectStore('history',{keyPath:'id'})
    db.createObjectStore('chunks')
    db.createObjectStore('cover')
  }}
})
export function historyScope(store:EditorStore){
  const handle=store.getDocumentFileHandle()
  return handle&&localHistoryKeys.get(handle)||localHistoryKeys.get(store.graph)||'draft:'+store.getRecoveryId()
}
export async function savedVersions(){
  return (await (await database.open()).getAll('history')).sort((a,b)=>b.saved-a.saved)
}
export async function versionCover(id:string){
  return (await database.open()).get('cover',id)
}
// Attach in-memory drafts to their first saved path, without adding private history to a shared .deck.
export async function bindDraftVersions(oldScope:string,scope:string) {
  if(!oldScope.startsWith('draft:')||scope===oldScope)return
  const tx=(await database.open()).transaction('history','readwrite')
  for(const entry of await tx.store.getAll()){
    if(entry.scope===oldScope)await tx.store.put({...entry,scope})
  }
  await tx.done
}

// The archive writer gives us media as isolated byte views. Hash bounded slices while they
// pass through, so changing a heading need not copy hundreds of megabytes for every version.
const MAX_PART=4*1024*1024
const BATCH=128*1024
async function pack(stream:ReadableStream<Uint8Array>){
  const chunks=new Map<string,Blob>()
  const parts:string[]=[]
  let size=0
  let batch=new Uint8Array(BATCH)
  let used=0
  async function push(bytes:Uint8Array<ArrayBuffer>){
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
    const key=Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('')
    parts.push(key)
    size+=bytes.length
    if(!chunks.has(key))chunks.set(key,new Blob([bytes]))
  }
  async function flush(){
    if(!used)return
    await push(batch.subarray(0,used))
    batch=new Uint8Array(BATCH)
    used=0
  }
  await stream.pipeTo(new WritableStream<Uint8Array>({async write(bytes){
    if(used+bytes.length>BATCH)await flush()
    if(bytes.length<BATCH){
      batch.set(bytes,used)
      used+=bytes.length
      return
    }
    for(let i=0;i<bytes.length;i+=MAX_PART)await push(bytes.slice(i,i+MAX_PART))
  }}))
  await flush()
  return {chunks,parts,size}
}
export async function saveVersion(store:EditorStore,fields:VersionDetails,automatic=false){
  const info=v.parse(detailsSchema,fields)
  const {graph,state,renderer}=store
  const scope=historyScope(store)
  const name=state.documentName
  const changedAt=store.lastEditedAt()
  const pageId=state.currentPageId
  const count=slideRows(graph,pageId).flat().length
  const cover=drawPreview(store,1024,true)
  const stream=await exportFigFileStream(graph,{pageId,documentName:name,ck:renderer?.ck,renderer:renderer??undefined})
  const {chunks,parts,size}=await pack(stream)
  if(store.graph!==graph||store.lastEditedAt()!==changedAt||historyScope(store)!==scope)throw new Error(labels().changed)
  const version:StageVersion={...info,id:crypto.randomUUID(),scope,saved:Date.now(),automatic,slides:count,document:name,parts,size}
  const tx=(await database.open()).transaction(['history','cover','chunks'],'readwrite')
  const data=tx.objectStore('chunks')
  const inserts=Array.from(chunks,async ([key,value])=>{
    if(!await data.getKey(key))await data.put(value,key)
  })
  await Promise.all([...inserts,tx.objectStore('history').put(version),
    ...(cover?[tx.objectStore('cover').put(new Blob([cover.slice()],{type:'image/png'}),version.id)]:[]),tx.done])
  if(automatic){
    const older=(await savedVersions()).filter(v=>v.scope===scope&&v.automatic).slice(10)
    for(const entry of older)await deleteVersion(entry.id,true)
  }
  return version
}
export async function renameVersion(id:string,fields:VersionDetails){
  const info=v.parse(detailsSchema,fields)
  const tx=(await database.open()).transaction('history','readwrite')
  const entry=await tx.store.get(id)
  if(entry)await tx.store.put({...entry,...info,automatic:false})
  await tx.done
}
export async function deleteVersion(id:string,onlyAutomatic=false){
  const tx=(await database.open()).transaction(['history','cover','chunks'],'readwrite')
  const entries=await tx.objectStore('history').getAll()
  const entry=entries.find(x=>x.id===id)
  if(!entry||onlyAutomatic&&!entry.automatic){await tx.done;return}
  const garbage=new Set(entry.parts)
  for(const item of entries){
    if(item.id===id)continue
    for(const part of item.parts)garbage.delete(part)
  }
  await Promise.all([
    tx.objectStore('history').delete(id),tx.objectStore('cover').delete(id),
    ...Array.from(garbage,key=>tx.objectStore('chunks').delete(key)),tx.done
  ])
}
async function versionFile(version:StageVersion){
  const tx=(await database.open()).transaction('chunks')
  const blobs=await Promise.all(version.parts.map(key=>tx.store.get(key)))
  await tx.done
  const parts:Blob[]=[]
  for(const blob of blobs){
    if(!blob)throw new Error(labels().unavailable)
    parts.push(blob)
  }
  const file=new File(parts,documentFileName(version.document+' · '+version.name,'slides'),{type:'application/octet-stream',lastModified:version.saved})
  if(file.size!==version.size)throw new Error(labels().unavailable)
  return file
}
function focusFirstSlide(store:EditorStore) {
  const first=slideRows(store.graph,store.state.currentPageId).flat().at(0)
  if(first){store.select([first.id]);store.focusSlide(first.id)}
}
export async function copyVersion(version:StageVersion){
  const copy=await openFileInNewTab(await versionFile(version))
  copy.markDocumentChanged()
  focusFirstSlide(copy)
}
export async function downloadVersion(version:StageVersion){
  const file=await versionFile(version)
  if(!stageHost){downloadBlob(file,file.name,file.type);return}
  const target=await chooseLocalFile(stageHost,{suggestedName:file.name})
  await file.stream().pipeTo(await target.createWritable())
}
export async function restoreVersion(store:EditorStore,version:StageVersion){
  const previous=store.graph
  const time=store.lastEditedAt()
  const scope=historyScope(store)
  function check(){
    if(store.graph!==previous||time!==store.lastEditedAt()||historyScope(store)!==scope||version.scope!==scope||store.state.presentation)throw new Error(labels().changed)
  }
  check()
  const file=await versionFile(version)
  // Always make a recoverable checkpoint before clearing undo history or replacing the graph.
  await saveVersion(store,{name:labels().before+' · '+version.name.slice(0,100),description:''})
  check()
  const imported=await readFigDocument(file)
  await applyImportedDocument(store,imported,undefined,{beforeReplace:check})
  localHistoryKeys.set(imported,scope)
  store.markDocumentChanged()
  focusFirstSlide(store)
  await store.fitCurrentPageToViewport()
  store.requestRender()
}
