import type { GPTRequest, GPTResponse, GPTStatus } from '@/app/editor/slides/outline/gpt'
import {shallowReactive,shallowRef} from 'vue'
import type { AppTheme } from '@/app/settings/theme'
import type { StageRequest } from './mcp'
import type { CodexRun, CodexResult } from './codex'
import type { AudienceNetwork, AudienceFrame, AudienceSession, AudienceEvent } from '@/app/editor/slides/audience/types'

/** Only the trusted main frame of the local desktop app gets this object. */
export interface LocalFile {
  name: string
  historyKey?:string
  modified: number
  size:number
  ticket:string
}

export interface LocalRecent {
  id: string
  name: string
  folder: string
  starred:boolean
  lastOpen:number
  key:string
}

type Subscribe<T> = (listener: (value: T) => void) => () => void

export type EditingSession = {id:string;roomId:string;role:'host'|'join';link:string|null}
export type EditingEvent = {id:string} & (
 | {type:'join'|'leave';peer:string}
 | {type:'data';peer:string;name:string;data:Uint8Array}
 | {type:'large';peer:string;name:string;file:string;length:number}
 | {type:'end'|'retry'|'connected'}
)
export type NativeMenuEntry = null | {id?:string;label:string;disabled?:boolean;checked?:boolean;children?:NativeMenuEntry[]}
export type NativeMenuGroup={label:string;items:NativeMenuEntry[]}
export interface AssistantRequest {id:string;locale:string;count:number;mode:'outline'|'write';notes:boolean;task:string;source:string}
export type AssistantResult={text?:string;device?:'metal'|'cpu';error?:'timeout'|'runtime'|'cancelled'|'invalid'|'missing'|'busy'|'length'|'limit'}
export type PhotoMode='cutout'|'text'
export type PhotoResult={error:'empty'|'unavailable'|'size'|'timeout'|'cancelled'|'busy'}|{json:string}|{png:Uint8Array}
export interface StageHost {
  dockCurrent():Promise<DockIcon>
  dockSet(name:string):Promise<DockIcon>
  mcpStatus():Promise<StageAccess>
  mcpEnable(enabled:boolean):Promise<StageAccess>
  onMCPRequest:Subscribe<StageRequest>
  mcpResult(id:string,reply:{error:string}|{result:unknown}):Promise<void>
  appearance(setting: AppTheme): void
  spelling(req:{words:string[];language:string}):Promise<string|undefined>
  stopSpelling():Promise<void>
  visionRun(req:{id:string;input:Uint8Array;mode:PhotoMode;locale:string}):Promise<PhotoResult>
  visionStop(id:string):Promise<void>
  gptStatus():Promise<GPTStatus>
  codexModels():Promise<{id:string;name:string}[]>
  codexRun(request:CodexRun):Promise<CodexResult>
  gptSend(request:GPTRequest):Promise<GPTResponse>
  gptStop(id:string):Promise<void>
  assistantInstalled():Promise<boolean>
  assistantRun(request:AssistantRequest):Promise<AssistantResult>
  assistantStop(id:string):Promise<void>
  onAssistant:Subscribe<{id:string;text:string}>
  menus(locale:string,groups:NativeMenuGroup[],design?:boolean):void
  onEditEvent: Subscribe<EditingEvent>
  editNetworks():Promise<AudienceNetwork[]>
  editOpen(role:EditingSession['role'],value:string):Promise<EditingSession>
  editResume(id:string):Promise<void>
  editData(id:string,name:string,data:Uint8Array,target:string|undefined,offset:number,total:number):Promise<void>
  editRead(id:string,file:string):Promise<Uint8Array>
  editStop(id:string):Promise<void>
  onAudience: Subscribe<AudienceEvent>
  audienceNetworks(): Promise<AudienceNetwork[]>
  audienceStart(address: string): Promise<AudienceSession>
  audienceFrame(id: string, view: AudienceFrame, image?: Uint8Array): Promise<void>
  audiencePulse(id: string): Promise<void>
  audienceStop(id: string): Promise<void>
  onCommand: Subscribe<string>
  onFile: Subscribe<LocalFile>
  onExit: Subscribe<void>
  onFullscreen: Subscribe<boolean>
  confirmLink(url: string): Promise<boolean>
  ready(): void
  approveExit(ok: boolean): void
  openFiles(): Promise<LocalFile[]>
  recent(): Promise<LocalRecent[]>
  recentAction(id:string,command:'star'|'unstar'|'forget'|'reveal'):Promise<void>
  openRecent(id: string): Promise<LocalFile>
  choose(options: { name: string }): Promise<{ id: string; name: string;historyKey?:string } | null>
  begin(id: string): Promise<string>
  chunk(tx: string, data: Uint8Array): Promise<void>
  end(tx: string, commit: boolean): Promise<void>
  fileInfo(id: string): Promise<{ name: string; modified: number; size: number }>
  readNext(ticket:string):Promise<Uint8Array<ArrayBuffer>>
  readCancel(ticket:string):Promise<void>
  fileBytes(id: string): Promise<LocalFile>
}
export interface StageAccess {enabled:boolean;problem:boolean}
export interface DockIcon {name:string;preview?:string}

export const stageHost = typeof window !== 'undefined' ? window.stageHost : undefined

export const localHistoryKeys=shallowReactive(new WeakMap<object,string>())
export const loadingLocalFile=shallowRef<{ticket:string;name:string;loaded:number;size:number}>()
export async function toBrowserFile({name,modified,ticket,size,historyKey}:LocalFile,host=stageHost){
  if(!host)throw Error('Local file service is unavailable.')
  let loaded=0
  const parts:Blob[]=[]
  try{
    do{
      if(size>24*1024*1024)loadingLocalFile.value={ticket,name,size,loaded}
      const block=await host.readNext(ticket)
      if((!block.length&&size)||block.length+loaded>size)throw Error('Incomplete file.')
      parts.push(new Blob([block]))
      loaded+=block.length
    }while(loaded<size)
    const file=new File(parts,name,{lastModified:modified,type:'application/octet-stream'})
    if(historyKey)localHistoryKeys.set(file,historyKey)
    return file
  }catch(error){
    await host.readCancel(ticket).catch(()=>{})
    throw error
  }finally{
    if(loadingLocalFile.value?.ticket===ticket)loadingLocalFile.value=undefined
  }
}
