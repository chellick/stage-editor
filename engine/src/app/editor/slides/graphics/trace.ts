import type {Options} from '@visioncortex/vtracer'
import {imageMimeType,imageSize} from '@open-pencil/scene-graph/images'
import {messageStores} from '@open-pencil/vue/i18n'
import type {Art} from './art'

export const presets=['poster','bw','photo'] as const
export const curves=['spline','polygon','pixel','lineart'] as const
export type Detail={preset:typeof presets[number];mode:typeof curves[number];max:number;colors:number;grain:number;threshold:number;adaptive:boolean}
export function defaultDetail():Detail{return {preset:'poster',mode:'spline',max:640,colors:12,grain:6,threshold:132,adaptive:false}}

export function traceSource(data:Uint8Array){
 const t=messageStores.graphics.get()
 const dim=imageSize(data)
 if(!dim)throw Error(t.unavailable)
 if(dim.width*dim.height>48_000_000||data.length>64*1024*1024)throw Error(t.sourceSize)
 return new Blob([new Uint8Array(data)],{type:imageMimeType(data)})
}
export function vectorize(image:Blob,spec:Detail,signal:AbortSignal){
  const options:Options={
    preset:spec.preset,mode:spec.mode,filterSpeckle:spec.grain,pathPrecision:2,
    simplify:spec.mode==='pixel'?0:spec.mode==='spline'?1:1.75,
    ...(spec.preset==='bw'?{clustering:'bw',adaptive:spec.adaptive,binaryThreshold:spec.threshold}:
      {maxColors:spec.colors,colorPrecision:spec.preset==='poster'?5:7})
  }
  const t=messageStores.graphics.get()
  return new Promise<Art>((resolve,reject)=>{
    const task=new Worker('/trace/trace.worker.js')
    const done=()=>{clearTimeout(timer);task.terminate();signal.removeEventListener('abort',cancel)}
    const cancel=()=>{done();reject(new DOMException('Cancelled','AbortError'))}
    const timer=setTimeout(()=>{done();reject(Error(t.complex))},20000)
    if(signal.aborted){cancel();return}
    signal.addEventListener('abort',cancel,{once:true})
    task.onerror=()=>{done();reject(Error(t.unavailable))}
    task.onmessage=({data}:MessageEvent<Art|{error:'blank'|'complex'|'unavailable'}>)=>{
       done()
       if('error' in data)reject(Error(t[data.error]))
       else resolve(data)
    }
    task.postMessage({image,max:spec.max,options})
  })
}
