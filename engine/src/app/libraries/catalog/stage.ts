import type { DBSchema } from 'idb'
import * as v from 'valibot'
import {
  createLibraryRevision,
  librarySummary,librarySummarySchema,
  type LibraryCatalog,type LibrarySummary,type ComponentLibraryRevision
} from '@open-pencil/core/library'
import {messageStores} from '@open-pencil/vue/i18n'
import {connectAppDatabase} from '@/app/storage/idb'
import {LibraryRevisionCache} from './cache'

interface LocalCatalog extends DBSchema {
  sources:{key:string;value:LibrarySummary}
}
const database=connectAppDatabase<LocalCatalog>({
  name:'stage-published-libraries',version:1,
  callbacks:{upgrade(db){db.createObjectStore('sources',{keyPath:'libraryId'})}}
})
const revisions=new LibraryRevisionCache()

// Only the revision selected in Publish goes into this catalog. The edit
// document, file names, slide notes and writable sources stay with their tabs.
export async function registerLocalLibrary(revision:ComponentLibraryRevision){
  const summary=librarySummary(revision.manifest)
  await revisions.cacheRevision(revision)
  const db=await database.open()
  const tx=db.transaction('sources','readwrite')
  const last=await tx.store.get(summary.libraryId)
  if(last&&last.latestRevisionId!==summary.latestRevisionId&&last.latestRevisionId!==revision.manifest.previousRevisionId){
    await tx.done
    throw Error(messageStores.slideLibrary.get().clash)
  }
  await tx.store.put(summary)
  await tx.done
}

export const stageCatalog:LibraryCatalog={
  async listLibraries(){
    const db=await database.open()
    const sources=await db.getAll('sources')
    return v.parse(v.array(librarySummarySchema),sources).sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt))
  },
  async getRevision(libraryId,id){
    const summary=await (await database.open()).get('sources',libraryId)
    if(!summary)throw Error(messageStores.slideLibrary.get().noSource)
    return revisions.getRevision(libraryId,id??summary.latestRevisionId)
  },
  async publishRevision(input){
    const revision=await createLibraryRevision(input)
    await registerLocalLibrary(revision)
    return revision
  }
}

export async function selectLocalLibrary():Promise<File|null>{
  return new Promise(resolve=>{
    const input=document.createElement('input')
    input.type='file'
    input.accept='.fig,.deck'
    input.addEventListener('change',()=>resolve(input.files?.[0]??null),{once:true})
    input.addEventListener('cancel',()=>resolve(null),{once:true})
    input.click()
  })
}
