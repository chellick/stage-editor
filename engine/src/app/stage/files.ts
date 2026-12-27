import { localHistoryKeys,toBrowserFile, type StageHost } from '@/app/stage/host'

const localIds = new WeakMap<FileSystemHandle,string>()
const CHUNK_BYTES = 2 * 1024 * 1024

/** Coalesce tiny archive records before crossing the process boundary. Never commit a partial
 * document. This writer supports both pipeTo (archives) and write/close (exports). */
async function fileStream(host: StageHost,id:string):Promise<FileSystemWritableFileStream> {
  const tx = await host.begin(id)
  const buffer = new Uint8Array(CHUNK_BYTES)
  let used = 0
  async function flush() {
    if (!used) return
    await host.chunk(tx, used === buffer.length ? buffer : buffer.slice(0,used))
    used = 0
  }
  async function push(data:Uint8Array){
    for(let offset=0;offset<data.length;){
      const length=Math.min(buffer.length-used,data.length-offset)
      buffer.set(data.subarray(offset,offset+length),used)
      used+=length
      offset+=length
      if(used===buffer.length)await flush()
    }
  }
  const stream = new WritableStream<FileSystemWriteChunkType>({
    async write(chunk) {
      try {
        if(chunk instanceof Blob){
          for(let offset=0;offset<chunk.size;offset+=CHUNK_BYTES){
            await push(new Uint8Array(await chunk.slice(offset,offset+CHUNK_BYTES).arrayBuffer()))
          }
          return
        }
        const data = typeof chunk === 'string' ? new TextEncoder().encode(chunk)
          : ArrayBuffer.isView(chunk) ? new Uint8Array(chunk.buffer,chunk.byteOffset,chunk.byteLength)
          : chunk instanceof ArrayBuffer ? new Uint8Array(chunk) : null
        if (!data) throw new TypeError('This document needs a sequential byte stream.')
        await push(data)
      } catch (error) {
        await host.end(tx,false)
        throw error
      }
    },
    async close() {
      try {
        await flush()
        await host.end(tx,true)
      } catch (error) {
        await host.end(tx,false)
        throw error
      }
    },
    abort: () => host.end(tx,false)
  })
  const rejectSeek = () => Promise.reject(new DOMException('Sequential file stream','NotSupportedError'))
  return Object.assign(stream,{
    async write(data:FileSystemWriteChunkType) {
      const writer = stream.getWriter()
      try { await writer.write(data) }
      finally { writer.releaseLock() }
    },
    seek: rejectSeek,
    truncate: rejectSeek
  })
}

/** Only an opaque ID ever reaches the editor. Having opened a document does not grant writes. */
export async function chooseLocalFile(host:StageHost, options:FilePickerOptions) {
  const choice = await host.choose({name:options.suggestedName ?? 'Untitled.deck'})
  if (!choice) throw new DOMException('Cancelled','AbortError')
  const { id, name } = choice
  const granted = async ():Promise<PermissionState> => 'granted'
  const handle:FileSystemFileHandle = {
    name, kind:'file',
    isSameEntry: async other => localIds.get(other) === id,
    queryPermission:granted, requestPermission:granted,
    getFile: async () => toBrowserFile(await host.fileBytes(id),host),
    createWritable: () => fileStream(host,id)
  }
  localIds.set(handle,id)
  if(choice.historyKey)localHistoryKeys.set(handle,choice.historyKey)
  return handle
}

export function localFileId(handle: FileSystemHandle) {
  return localIds.get(handle)
}
