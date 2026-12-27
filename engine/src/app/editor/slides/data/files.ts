import {SHEET_LIMITS,type DataSheet} from '@open-pencil/core/io/tabular'
import {messageStores} from '@open-pencil/vue/i18n'

/** Isolate decompression and XML parsing. Closing the editor cancels the worker too. */
export async function readSheets(file:File,signal:AbortSignal){
  const failed=()=>Error(messageStores.slideData.get().format)
  if(file.size>SHEET_LIMITS.fileBytes||!file.size)throw failed()
  const bytes=await file.arrayBuffer()
  if(signal.aborted)throw new DOMException('Aborted','AbortError')
  const worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'})
  let timer:ReturnType<typeof setTimeout>|undefined
  try{
    return await new Promise<DataSheet[]>((resolve,reject)=>{
      timer=setTimeout(()=>reject(failed()),12000)
      signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true})
      worker.onmessage=(event:MessageEvent<DataSheet[]|null>)=>{
        const sheets=event.data
        if(!sheets?.length||!sheets[0]?.rows.length)reject(failed())
        else resolve(sheets)
      }
      worker.onerror=event=>{event.preventDefault();reject(failed())}
      worker.postMessage({name:file.name,bytes},[bytes])
    })
  }finally{clearTimeout(timer);worker.terminate()}
}
