'use strict'
const {app}=require('electron')
const net=require('node:net')
const path=require('node:path')
const fs=require('node:fs')
const {randomUUID}=require('node:crypto')
const {allowed}=require('./mcp/tools.cjs')

// One request per connection. Never listen on a TCP port or accept a file
// name, JavaScript expression or arbitrary IPC command from an MCP client.
function bindMCP(win,bind){
  const dir=path.join(app.getPath('userData'),'Codex')
  const socket=path.join(dir,'stage.sock')
  const disabled=path.join(dir,'disabled')
  let server,problem=false
  const connections=new Set()
  const pending=new Map()
  function status(){return {enabled:!!server?.listening,problem}}
  function stop(){
    for(const client of connections)client.destroy()
    server?.close()
    server=undefined
  }
  function handle(client){
    connections.add(client)
    const id=randomUUID()
    let buffer='',sent=false
    const reply=value=>{
      pending.delete(id)
      if(!client.destroyed)client.end(JSON.stringify(value)+'\n')
    }
    client.setEncoding('utf8')
    client.setTimeout(25000,()=>client.destroy())
    client.on('close',()=>{connections.delete(client);pending.delete(id)})
    client.on('error',()=>client.destroy())
    client.on('data',chunk=>{
      if(sent)return
      buffer+=chunk
      if(Buffer.byteLength(buffer)>512*1024)return client.destroy()
      if(!buffer.includes('\n'))return
      sent=true
      try{
        const {name,args}=JSON.parse(buffer)
        if(!allowed(name,args))return reply({error:'Invalid Stage command or arguments.'})
        if(pending.size>=8||win.isDestroyed()||win.webContents.isLoadingMainFrame())return reply({error:'Stage is busy. Try again.'})
        pending.set(id,reply)
        win.webContents.send('stage:mcp-request',{id,name,args})
      }catch{reply({error:'Stage could not accept this request.'})}
    })
  }
  function start(){
    if(server)return
    problem=false
    try{
      const prev=fs.lstatSync(socket,{throwIfNoEntry:false})
      if(prev){
        if(!prev.isSocket()||prev.uid!==process.getuid())throw Error('Unexpected socket owner')
        // Electron has already acquired this profile's single-instance lock.
        fs.unlinkSync(socket)
      }
      const listener=net.createServer(handle)
      server=listener
      listener.maxConnections=16
      listener.on('error',()=>{if(listener===server){stop();problem=true}})
      listener.listen(socket)
      fs.chmodSync(socket,0o600)
    }catch{stop();problem=true}
  }
  try{
    fs.mkdirSync(dir,{recursive:true,mode:0o700})
    const meta=fs.lstatSync(dir)
    if(!meta.isDirectory()||meta.uid!==process.getuid())throw Error('Unsafe profile')
    fs.chmodSync(dir,0o700)
    if(!fs.existsSync(disabled))start()
  }catch{problem=true}
  bind('mcp-status',status)
  bind('mcp-enable',value=>{
    if(problem&&!server)return status()
    if(value===false){
      stop()
      fs.writeFileSync(disabled,'off',{mode:0o600})
    }else if(value===true){
      if(fs.existsSync(disabled))fs.unlinkSync(disabled)
      start()
    }
    return status()
  })
  bind('mcp-result',(id,result)=>pending.get(id)?.(result))
  win.webContents.on('render-process-gone',()=>{for(const respond of pending.values())respond({error:'Stage renderer is unavailable.'})})
  app.once('will-quit',stop)
}
module.exports={bindMCP}
