/* Executed entirely inside QuickJS. This file is shipped as a string by Vite.
 * The only connection to the editor is a request/response pair of JSON strings. */
(function installPluginAPI(host, setup) {
  'use strict'
  const pending = new Map(), references = new Map(), objects = new WeakMap()
  const mixed = Symbol('mixed'), method = Symbol('method')
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  function encodeBytes(data) {
    let output=''
    for (let i=0;i<data.length;i+=3) {
      const n=(data[i]<<16)|((data[i+1]||0)<<8)|(data[i+2]||0)
      output+=alphabet[n>>>18]+alphabet[(n>>>12)&63]+(i+1<data.length?alphabet[(n>>>6)&63]:'=')+(i+2<data.length?alphabet[n&63]:'=')
    }
    return output
  }
  function decodeBytes(str) {
    const data=new Uint8Array((str.length*3>>2)-(str.endsWith('==')?2:str.endsWith('=')?1:0))
    let i=0
    for(let k=0;k<str.length;k+=4) {
      const n=(alphabet.indexOf(str[k])<<18)|(alphabet.indexOf(str[k+1])<<12)|(Math.max(0,alphabet.indexOf(str[k+2]))<<6)|Math.max(0,alphabet.indexOf(str[k+3]))
      data[i++]=n>>>16; data[i++]=(n>>>8)&255; data[i++]=n&255
    }
    return data
  }
  function encode(key,value) {
    if (value===undefined) return {__stage:'empty'}
    if (value===mixed) return {__stage:'mixed'}
    if (value instanceof Uint8Array) return {__stage:'data',value:encodeBytes(value)}
    if (value instanceof ArrayBuffer)return {__stage:'bytes',value:encodeBytes(new Uint8Array(value))}
    if (objects.has(value)) return {__stage:'ref',index:objects.get(value)}
    if (typeof value==='number'&&!Number.isFinite(value)) throw TypeError('Expected a finite number.')
    return value
  }
  function decode(key,value) {
    if (typeof value!=='object'||!value)return value
    switch(value.__stage) {
      case 'ref': return getObject(value.index,value.kind)
      case 'mixed': return mixed
      case 'empty': return undefined
      case 'method': return method
      case 'data': return decodeBytes(value.value)
      default: return value
    }
  }
  function response(json){
    const packet=JSON.parse(json,decode)
    if(packet.error!==undefined) throw new Error(packet.error)
    if(packet.ticket) return new Promise((resolve,reject)=>pending.set(packet.ticket,{resolve,reject}))
    return packet.value
  }
  function ask(op,id,key,...args) {return response(host(JSON.stringify([op,id,key,args],encode)))}
  const action=(key,...args)=>ask('host',0,key,...args)
  function descend(obj,fn,deep,first){
    const found=[],stack=(obj.children||[]).slice().reverse()
    while(stack.length){
      const node=stack.pop()
      if(!fn||fn(node)){
        if(first)return node
        found.push(node)
      }
      if(deep){
        const children=node.children||[]
        for(let i=children.length-1;i>=0;i--)stack.push(children[i])
      }
    }
    return first?null:found
  }
  const events=new Map(), listeners=[]
  function on(type,fn){
    if(typeof fn!=='function')throw TypeError('Expected an event listener')
    if(!events.has(type))events.set(type,new Set())
    if(!events.get(type).size)action('listen',type,true)
    events.get(type).add(fn)
  }
  function off(type,fn){
    const hooks=events.get(type)
    if(hooks?.delete(fn)&&!hooks.size)action('listen',type,false)
  }
  let closing=false
  function notifyClose(){
    if(closing)return
    closing=true
    for(const fn of [...events.get('close')||[]])fn()
  }
  const ui={
    onmessage:undefined,
    postMessage:msg=>action('post',msg),
    resize:(w,h)=>action('resize',w,h),
    hide:()=>action('visibility',false),show:()=>action('visibility',true),close:()=>action('hide'),
    reposition:(x,y)=>action('move',x,y),getPosition:()=>action('position'),
    on:(key,fn)=>{if(key==='message')listeners.push(fn)},
    off:(key,fn)=>{const at=listeners.indexOf(fn);if(key==='message'&&at>=0)listeners.splice(at,1)}
  }
  const clientStorage={
    async getAsync(key){const text=action('read',key);return text===undefined?undefined:JSON.parse(text)},
    async setAsync(key,value){if(value===undefined)return action('delete',key);action('write',key,JSON.stringify(value))},
    async deleteAsync(key){action('delete',key)},
    async keysAsync(){return action('keys')}
  }
  const parameterListeners=new Set()
  const parameters={
    on(type,fn){if(type==='input'&&typeof fn==='function')parameterListeners.add(fn)},
    off(type,fn){if(type==='input')parameterListeners.delete(fn)},
    once(type,fn){const one=e=>{parameters.off(type,one);return fn(e)};parameters.on(type,one)}
  }
  const api={
    mixed, ui,clientStorage, parameters,apiVersion:'1.0.0',editorType:setup.design?(setup.figjam?'figjam':'figma'):'slides',mode:'default',
    pluginId:setup.id,command:setup.command||'', currentUser:null, activeUsers:[],
    showUI:(html,options)=>action('show',html,options||{}),
    closePlugin:message=>{notifyClose();action('close',message===undefined?'':String(message))},
    notify:message=>{action('log',String(message));return {cancel(){}}},
    on,off,once:(type,fn)=>{const one=(...args)=>{off(type,one);return fn(...args)};on(type,one)},
    commitUndo(){},skipInvisibleInstanceChildren:false
  }
  function getObject(id,kind){
    if(references.has(id))return references.get(id)
    const extras=kind==='api'?api:kind==='stage'?{version:'1.2.0',locale:setup.locale,isQuerying:setup.query}:Object.create(null)
    const proxy=new Proxy(Object.create(null),{
      get(_,key){
        if(key===Symbol.toStringTag)return 'StageObject'
        if(typeof key!=='string'||key==='then'||key==='toJSON')return undefined
        if(key==='toString')return ()=>kind==='node'?'[Node '+proxy.name+']':'[PluginAPI]'
        if(Object.prototype.hasOwnProperty.call(extras,key))return extras[key]
        if(kind==='node'){
          if(['findAll','findOne','findChildren','findChild'].includes(key)){
            return fn=>descend(proxy,fn,key==='findAll'||key==='findOne',key==='findOne'||key==='findChild')
          }
        }
        const value=ask('get',id,key)
        if(value!==method)return value
        const fn=(...args)=>ask('call',id,key,...args)
        if(kind!=='api'&&kind!=='stage')extras[key]=fn
        return fn
      },
      set(_,key,value){
        if(kind==='api'&&key==='skipInvisibleInstanceChildren'){api[key]=!!value;return true}
        if(typeof key!=='string')return false
        ask('set',id,key,value);return true
      },
      has(_,key){return proxy[key]!==undefined}
    })
    references.set(id,proxy)
    objects.set(proxy,id)
    return proxy
  }
  function print(...values) {
    const s=values.map(value=>{
      if(typeof value==='string')return value
      if(value instanceof Error)return String(value)
      try{return JSON.stringify(value,encode)}catch{return String(value)}
    }).join(' ')
    action('log',s.slice(0,4096))
  }
  let timer=0
  const timers=new Set(),intervals=new Map(),failures=[]
  function repeat(fn,ms=0,...args){
    if(typeof fn!=='function')throw TypeError('Expected a callback')
    const id=++timer
    action('interval',id,Math.max(0,Number(ms)))
    intervals.set(id,()=>fn(...args))
    return id
  }
  function stopTimer(id){
    timers.delete(id)
    if(intervals.delete(id))action('cancelInterval',id)
  }
  function schedule(fn,ms=0,...args){
    const id=++timer
    timers.add(id)
    action('wait',Math.max(0,ms)).then(()=>{if(timers.delete(id))return fn(...args)}).catch(e=>failures.push(e))
    return id
  }
  Object.assign(globalThis,{
    figma:getObject(0,'api'),stage:getObject(1,'stage'),
    __html__:setup.html,__uiFiles__:setup.files,
    console:{log:print,info:print,warn:print,error:print,debug:print,clear(){},assert:(ok,...values)=>{if(!ok)print('Assertion failed',...values)}},
    setTimeout:schedule,clearTimeout:stopTimer,setInterval:repeat,clearInterval:stopTimer,
    atob:text=>Array.from(decodeBytes(text),c=>String.fromCharCode(c)).join(''),
    btoa:text=>encodeBytes(Uint8Array.from(text,c=>c.charCodeAt(0))),
    queueMicrotask:fn=>Promise.resolve().then(fn)
  })
  return {
    deliver(ticket,packet){
      const call=pending.get(ticket)
      if(!call)return
      pending.delete(ticket)
      try{call.resolve(response(packet))}catch(e){call.reject(e)}
    },
    async event(type,json){
      const data=JSON.parse(json,(key,value)=>{
        if((type!=='message'&&type!=='drop')||!value||typeof value!=='object'||typeof value.__stageBinary!=='string')return value
        const bytes=decodeBytes(value.__stageBinary)
        return value.buffer===true?bytes.buffer:bytes
      })
      if(type==='timer'){await intervals.get(data)?.()}
      else if(type==='textreview'){
        const callbacks=[...events.get(type)||[]]
        if(!callbacks.length)throw Error('Missing figma.on("textreview") handler.')
        for(let index=0;index<data.length;index++){
          for(const fn of callbacks){
            const issues=await fn({text:data[index]})
            if(issues?.length)action('review',{index,issues})
          }
        }
      }
      else if(type==='input'){
        const result={
          setSuggestions:items=>action('suggest','setSuggestions',items),
          setError:message=>action('suggest','setError',String(message)),
          setLoadingMessage:label=>action('suggest','setLoadingMessage',String(label))
        }
        for(const fn of [...parameterListeners])await fn({...data,result})
      }else if(type==='drop'){
        const {slide,files,...fields}=data
        const node=await figma.getNodeByIdAsync(slide)
        if(!node||node.type!=='SLIDE')throw Error('Missing slide.')
        const payload={...fields,node,files:files.map(({name,type,bytes})=>({
          name,type,getBytesAsync:async()=>bytes.slice(),getTextAsync:async()=>action('decodeUTF8',bytes)
        }))}
        for(const fn of [...events.get(type)||[]]){
          if(await fn(payload)===false)action('consume')
        }
      }else if(type==='message'){
        if(ui.onmessage)await ui.onmessage(data,{origin:'null'})
        for(const fn of listeners)await fn(data,{origin:'null'})
      }else if(type==='close')notifyClose()
      else{
        if(type==='documentchange'){
          for(const change of data.documentChanges){
            if(change.type!=='DELETE')change.node=figma.getNodeById(change.id)
          }
        }
        for(const fn of [...events.get(type)||[]]){
          if(type==='selectionchange'||type==='currentpagechange')await fn()
          else await fn(data)
        }
      }
    },
    check(){if(failures.length)throw failures[0]}
  }
})
