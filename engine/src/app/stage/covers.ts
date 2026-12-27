import type {DBSchema} from 'idb'
import {shallowRef} from 'vue'
import type {Editor} from '@open-pencil/core'
import {renderNodesToImage} from '@open-pencil/core/io/formats/raster'
import {slideRows} from '@open-pencil/scene-graph/slides'
import {documentThumbnailId} from '@open-pencil/scene-graph/thumbnail'
import {drawHomeCardCover} from '@/app/recent-files'
import {connectAppDatabase} from '@/app/storage/idb'

export interface Preview {key:string;count:number;image:Blob;captured:number}
interface Store extends DBSchema {cards:{key:string;value:Preview}}
const cache=connectAppDatabase<Store>({
  name:'stage-file-previews',version:1,
  callbacks:{upgrade(db){db.createObjectStore('cards',{keyPath:'key'})}}
})
export const changesToPreviews=shallowRef('')
export async function savedPreview(key:string){return (await cache.open()).get('cards',key)}
export async function removePreview(key:string){await (await cache.open()).delete('cards',key)}
/** Cache a rendered slide, not a crop of the multirow canvas. Respect the
 * explicit thumbnail flag on documents imported from design tools. */
export function drawPreview(editor:Editor,width:number,focused=false):Uint8Array|null{
  const {graph,state,renderer}=editor
  if(!renderer?.fontsLoaded)return null
  const page=state.currentPageId
  const slides=slideRows(graph,page).flat()
  const thumbnail=documentThumbnailId(graph)
  const target=(focused&&slides.find(n=>n.id===state.focusedSlideId))||
    slides.find(n=>n.id===thumbnail)||slides.find(n=>n.visible)||slides[0]
  if(!target||target.width<=0||target.height<=0)return drawHomeCardCover(editor,renderer)
  return renderNodesToImage(renderer.ck,renderer,graph,page,[target.id],{
    scale:Math.min(width/target.width,width/target.height),format:'PNG',useAbsoluteBounds:true
  })
}
async function remember(editor:Editor,key:string){
  const {graph,state,renderer}=editor
  if(!renderer)return
  if(!renderer.fontsLoaded)await renderer.whenFontsLoaded()
  if(graph!==editor.graph||renderer!==editor.renderer)return
  const bytes=drawPreview(editor,600)
  if(!bytes)return
  const image=new Blob([bytes.slice()],{type:'image/png'})
  const db=await cache.open()
  const count=slideRows(graph,state.currentPageId).flat().length
  await db.put('cards',{key,image,count,captured:Date.now()})
  changesToPreviews.value=key+' '+performance.now()
  if(await db.count('cards')>130){
    const cards=await db.getAll('cards')
    const older=cards.sort((a,b)=>b.captured-a.captured).slice(120)
    await Promise.all(older.map(item=>db.delete('cards',item.key)))
  }
}
// An unavailable cache must never turn a successful write into a save failure.
export function rememberPreview(editor:Editor,key:string){
  void remember(editor,key).catch(()=>{})
}
