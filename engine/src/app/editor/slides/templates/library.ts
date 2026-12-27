import {isEqual} from 'es-toolkit'
import type {DBSchema} from 'idb'
import * as v from 'valibot'
import {applySlideTemplate,captureSlideTemplate, type Editor,type SlideTemplateSnapshot,type TemplateBindings} from '@open-pencil/core'
import {renderNodesToImage} from '@open-pencil/core/io/formats/raster'
import type {SceneNode} from '@open-pencil/scene-graph'
import {messageStores} from '@open-pencil/vue/i18n'
import {readInteraction} from '@/app/editor/slides/live'
import {canEditMedia} from '@/app/editor/slides/media/actions'
import {withField} from '@/app/editor/slides/metadata'
import {deckThemes,installTheme,prepareTheme,readTheme,setThemeData,slideTheme} from '@/app/editor/slides/themes'
import {freeTheme,type DeckTheme} from '@/app/editor/slides/themes/presets'
import {binaryStorage,connectAppDatabase,readStoredBinary,type StoredBinary} from '@/app/storage/idb'

const templateName=v.pipe(v.string(),v.trim(),v.minLength(1),v.maxLength(120))
const entrySchema=v.object({
  id:v.pipe(v.string(),v.uuid()),name:templateName,saved:v.number(),width:v.number(),height:v.number()
})
type Entry=v.InferOutput<typeof entrySchema>
type RecordBody=Omit<SlideTemplateSnapshot,'images'>&{images:Map<string,StoredBinary>;theme:DeckTheme|null}
interface SlideLibrary extends DBSchema {
  cards:{key:string;value:Entry&{image:StoredBinary|null}}
  snapshots:{key:string;value:RecordBody}
}
const library=connectAppDatabase<SlideLibrary>({
  name:'stage-slide-templates',version:1,
  callbacks:{upgrade(database){
    database.createObjectStore('cards',{keyPath:'id'})
    database.createObjectStore('snapshots')
  }}
})
export type TemplateCard=Entry&{preview:Blob|null}

export async function listTemplates(){
  const records=await (await library.open()).getAll('cards')
  const result:TemplateCard[]=[]
  for(const entry of records){
    const checked=v.safeParse(entrySchema,entry)
    if(!checked.success)continue
    const bytes=entry.image&&await readStoredBinary(entry.image)
    result.push({...checked.output,preview:bytes?new Blob([bytes.slice()],{type:'image/png'}):null})
  }
  return result.sort((a,b)=>b.saved-a.saved)
}
function preview(editor:Editor,slide:SceneNode){
  const renderer=editor.renderer
  if(!renderer?.fontsLoaded)return null
  return renderNodesToImage(renderer.ck,renderer,editor.graph,editor.state.currentPageId,[slide.id],{
    scale:Math.min(480/slide.width,320/slide.height),format:'PNG',useAbsoluteBounds:true
  })
}

/** Store a small index separately. Opening the picker must never load users' video files. */
export async function saveTemplate(editor:Editor,id:string,name:string){
  const graph=editor.graph
  const slide=graph.getNode(id)
  if(!slide||slide.type!=='SLIDE'||graph.pageOf(id)!==editor.state.currentPageId)return null
  const card=v.parse(entrySchema,{id:crypto.randomUUID(),name,saved:Date.now(),width:slide.width,height:slide.height})
  const theme=readTheme(slide)?slideTheme(graph,slide):null
  const snapshot=captureSlideTemplate(graph,slide)
  const image=preview(editor,slide)
  const store=await binaryStorage()
  const images=new Map<string,StoredBinary>()
  for(const [key,data] of snapshot.images)images.set(key,store(data))
  const db=await library.open()
  const transaction=db.transaction(['cards','snapshots'],'readwrite')
  await Promise.all([
    transaction.objectStore('cards').put({...card,image:image?store(image):null}),
    transaction.objectStore('snapshots').put({...snapshot,images,theme},card.id),
    transaction.done
  ])
  return card.id
}
export async function renameTemplate(id:string,name:string){
  const next=v.parse(templateName,name)
  const db=await library.open()
  const transaction=db.transaction('cards','readwrite')
  const current=await transaction.store.get(id)
  if(current)await transaction.store.put({...current,name:next})
  await transaction.done
}
export async function deleteTemplate(id:string){
  const db=await library.open()
  const transaction=db.transaction(['cards','snapshots'],'readwrite')
  await Promise.all([transaction.objectStore('cards').delete(id),transaction.objectStore('snapshots').delete(id),transaction.done])
}
function bindTheme(editor:Editor,snapshot:SlideTemplateSnapshot,from:DeckTheme,to:DeckTheme){
  function refs(source:{id:string;ref?:string}[],local:{id:string;ref?:string}[]) {
    const ids=new Map<string,string>()
    for(const entry of source){
      const target=local.find(e=>e.id===entry.id)
      if(entry.ref&&target?.ref)ids.set(entry.ref,target.ref)
    }
    return ids
  }
  const styles=refs(from.styles,to.styles),variables=refs(from.paints,to.paints)
  const result:TemplateBindings={styles,variables}
  const before=snapshot.variableDependencies.collections.find(c=>c.id===from.collection)
  const after=to.collection&&editor.graph.variableCollections.get(to.collection)
  if(before&&after){
    result.collections=new Map([[before.id,after.id]])
    result.modes=new Map([[before.defaultModeId,after.defaultModeId]])
  }
  return result
}
function localTheme(id:string,source:DeckTheme,available:Map<string,DeckTheme>){
  const linked=source.library&&[...available.values()].find(theme=>theme.library===source.library)
  if(linked&&isEqual(freeTheme(linked,''),freeTheme(source,'')))return linked
  const existing=available.get(source.id)
  if(!existing)return {...freeTheme(source,source.id),library:source.library,revision:source.revision}
  if(isEqual(freeTheme(existing,''),freeTheme(source,'')))return existing
  return available.get(id)??{...freeTheme(source,id),name:source.name.slice(0,142)+' · '+messageStores.gallery.get().template}
}
export async function insertSavedTemplate(editor:Editor,id:string,blankId?:string){
  const graph=editor.graph
  const page=editor.state.currentPageId
  const focus=editor.state.focusedSlideId
  const row=await (await library.open()).get('snapshots',id)
  const t=messageStores.gallery.get()
  if(!row||row.nodes.length!==1||row.nodes[0]?.type!=='SLIDE'||!(row.images instanceof Map))throw Error(t.unavailable)
  const {images,theme,...data}=row
  const snapshot:SlideTemplateSnapshot={...data,images:new Map()}
  for(const [hash,stored] of images){
    if(graph.images.has(hash))continue
    const bytes=await readStoredBinary(stored)
    if(!bytes)throw Error(t.unavailable)
    snapshot.images.set(hash,bytes)
  }
  if(theme)await prepareTheme(theme)
  if(graph!==editor.graph||page!==editor.state.currentPageId||focus!==editor.state.focusedSlideId||editor.state.presentation)return false
  if(blankId&&!canEditMedia(editor,graph.getNode(blankId)))return false
  const available=deckThemes(editor)
  const ids=editor.addSlideLayouts([{background:'#FFFFFF',layers:[],instantiate:(target,slide)=>{
    const destination=theme?installTheme(target,localTheme(id,theme,available)):null
    const bindings=theme&&destination?bindTheme(editor,snapshot,theme,destination):undefined
    const copied=applySlideTemplate(target,slide,snapshot,bindings)
    if(destination)setThemeData(target,slide,destination)
    for(const key of copied.values()){
      const node=target.getNode(key)
      const live=node&&readInteraction(node)
      if(node&&live?.kind==='prototype'){
        const choices=live.choices.flatMap(ref=>copied.has(ref)?[copied.get(ref)??'']:[])
        target.updateNode(key,{pluginData:withField(node,'live-v1',{...live,choices})})
      }
    }
  }}],blankId)
  if(!ids?.length)return false
  editor.setTool('SELECT')
  await editor.loadFontsForNodes(ids)
  editor.requestRender()
  return true
}
