import type { DBSchema } from 'idb'
import {shallowRef} from 'vue'
import {
  browserFaceDescriptors,chooseInstalledFace,fontManager,installedFamilies,installedPostScriptFace,
  isWOFF2,memoryFontReader,readInstalledFaces,readSfntFaces,sfntFont,standaloneFace,fontTableView,
  type HostFontFamily,type InstalledFace
} from '@open-pencil/core/text'
import {standardStyleName,styleSpelling,normalizeFontFamily} from '@open-pencil/scene-graph/font-style'
import {messageStores} from '@open-pencil/vue/i18n'
import {binaryStorage,connectAppDatabase,readStoredBinary,type StoredBinary} from '@/app/storage/idb'
import {offlinePack,expandCatalog,type OfflineFamily} from './catalog'

interface FaceFile{key:string;path?:string;cyrillic?:boolean}
type Face=InstalledFace<FaceFile>
export interface UserFont{ id:string;name:string;size:number;faces:Face[] }
interface FontFiles extends DBSchema{
  sources:{key:string;value:UserFont}
  data:{key:string;value:StoredBinary}
}
const database=connectAppDatabase<FontFiles>({
  name:'stage-type-library',version:1,
  callbacks:{upgrade(db){
    db.createObjectStore('sources',{keyPath:'id'})
    db.createObjectStore('data')
  }}
})
export const userFonts=shallowRef<UserFont[]>([])
function faceList(rows:OfflineFamily[]):Face[]{
  return rows.flatMap(row=>row.files.map(file=>{
  const axis=file.weightAxis
  const instances=axis?Array.from({length:9},(_,i)=>(i+1)*100).filter(w=>w>=axis[0]&&w<=axis[1])
    .map(weight=>({name:standardStyleName(weight,file.italic),postscriptName:'',weight})):[]
  const weightAxis:[number,number]|null=axis?[axis[0],axis[1]]:null
  return {
    family:row.family,aliases:[],style:file.style,postscriptName:file.postscript,listed:null,
    instances,weight:file.weight,italic:file.italic,normalWidth:file.normalWidth??true,weightAxis,
    drawable:true,handle:{key:file.path,path:file.path}
  }
}))
}
const bundled=faceList(offlinePack.value)
const byName=new Map<string,Face[]>()
let all:Face[]=bundled
let active:Promise<HostFontFamily[]>|undefined
let families:HostFontFamily[]=installedFamilies(all)
const cache=new Map<string,Promise<ArrayBuffer|null>>()
const css=new Map<string,FontFace>()
const MAX_SIZE=64*1024*1024
function updateList(){
  all=[...userFonts.value.flatMap(f=>f.faces),...bundled]
  byName.clear()
  for(const face of all){
    for(const name of [face.family,...face.aliases,face.listed?.family]){
      if(!name)continue
      const key=styleSpelling(name)
      const list=byName.get(key)
      if(!list)byName.set(key,[face])
      else if(!list.includes(face))list.push(face)
    }
  }
  families=installedFamilies(all)
  fontManager.setHostFontCatalog(families)
}
async function readFile(file:FaceFile){
  if(file.path){
    const res=await fetch(file.path)
    if(!res.ok)throw Error('Missing local font '+file.key)
    return await res.arrayBuffer()
  }
  const bytes=await readStoredBinary(await (await database.open()).get('data',file.key))
  return bytes?.slice().buffer??null
}
async function loadPersonal(family:string,style:string){
  await active
  const options=byName.get(styleSpelling(family))??byName.get(styleSpelling(normalizeFontFamily(family)))
  const face=options&&chooseInstalledFace(options,family,style)
  if(!face)return null
  const ref=face.handle
  let request=cache.get(ref.key)
  if(!request){
    request=readFile(ref).catch(error=>{cache.delete(ref.key);throw error})
    cache.set(ref.key,request)
    if(cache.size>24)cache.delete(cache.keys().next().value??'')
  }
  const data=await request
  if(!data)return null
  const name=ref.key+'|'+family
  if(!css.has(name)){
    const font=new FontFace(family,data,browserFaceDescriptors(face.style,data))
    css.set(name,font)
    void font.load().then(()=>{
      if(css.get(name)===font)document.fonts.add(font)
    }).catch(()=>{css.delete(name)})
  }
  return data
}
/** Keep the catalog small. No font files are loaded until a text run or a preview needs them. */
export function personalFonts(){
  if(!active){
    updateList()
    fontManager.setHostFontLoader(loadPersonal)
    fontManager.setHostPostScriptLookup(async name=>{
      await active
      return installedPostScriptFace(all,name)
    })
    active=Promise.all([
      database.open().then(db=>db.getAll('sources')).catch(()=>[]),
      expandCatalog().catch((error:unknown)=>{console.warn('Stage font catalog unavailable',error);return []})
    ]).then(([rows,extra])=>{
      bundled.push(...faceList(extra))
      userFonts.value=rows
      updateList()
      return families
    }).catch(()=>families)
  }
  return active.then(()=>families)
}
export async function importFont(file:File){
  await personalFonts()
  const labels=messageStores.typeLibrary.get()
  if(!file.size||file.size>MAX_SIZE)throw Error(labels.tooLarge)
  const original=await file.arrayBuffer()
  if(isWOFF2(original)&&(original.byteLength<48||new DataView(original).getUint32(16)>MAX_SIZE))throw Error(labels.tooLarge)
  const source=new Uint8Array(await sfntFont(original))
  const reader=memoryFontReader(source)
  const id=crypto.randomUUID()
  const directories=await readSfntFaces(reader)
  const faces=await readInstalledFaces(reader,(face):FaceFile=>({key:id+'-'+face.index}))
  const usable=faces.filter(f=>f.drawable&&f.family&&!f.family.startsWith('.')&&f.family.length<160)
  if(!usable.length)throw Error(labels.invalid)
  const entries:{face:Face;data:Uint8Array<ArrayBuffer>}[]=[]
  let total=0
  for(const face of usable){
    const directory=directories.find(d=>face.handle.key===id+'-'+d.index)
    if(!directory)continue
    const size=directory.tables.reduce((sum,t)=>sum+t.length,0)
    if(size+total>160*1024*1024)throw Error(labels.tooLarge)
    const data=standaloneFace(source,directory)
    if(!data)continue
    // Ask the browser's OpenType sanitizer before keeping a new face.
    const preview=new FontFace('Stage font preview',data)
    await preview.load()
    // Keep the OS/2 Cyrillic coverage bit with the imported face, so later
    // sessions can filter it without reopening every user font from disk.
    const os2=fontTableView(data.buffer,'OS/2')
    if(os2&&os2.byteLength>=46)face.handle.cyrillic=!!(os2.getUint32(42)&(1<<9))
    total+=data.byteLength
    entries.push({face,data})
  }
  if(!entries.length)throw Error(labels.invalid)
  const db=await database.open()
  const store=binaryStorage()
  const packBytes=await store
  const row:UserFont={id,name:file.name,size:total,faces:entries.map(e=>e.face)}
  const tx=db.transaction(['data','sources'],'readwrite')
  await Promise.all([
    ...entries.map(entry=>tx.objectStore('data').put(packBytes(entry.data),entry.face.handle.key)),
    tx.objectStore('sources').put(row),tx.done
  ])
  userFonts.value=[row,...userFonts.value]
  updateList()
  for(const {face,data} of entries){
    await fontManager.markLoaded(face.family,face.style,data.buffer,'local')
    await loadPersonal(face.family,face.style)
  }
  return row
}
export async function forgetFont(id:string){
  const item=userFonts.value.find(f=>f.id===id)
  if(!item)return
  const db=await database.open()
  const tx=db.transaction(['data','sources'],'readwrite')
  await Promise.all([
    ...item.faces.map(face=>tx.objectStore('data').delete(face.handle.key)),
    tx.objectStore('sources').delete(id),tx.done
  ])
  for(const face of item.faces){
    cache.delete(face.handle.key)
    for(const [key,font] of css)if(key.startsWith(face.handle.key+'|')){
      document.fonts.delete(font)
      css.delete(key)
    }
  }
  userFonts.value=userFonts.value.filter(f=>f.id!==id)
  updateList()
}
