'use strict'
const {app}=require('electron')
const {spawn}=require('node:child_process')
const path=require('node:path')
const program=()=>app.isPackaged?path.join(process.resourcesPath,'..','Helpers','StageVision'):path.resolve(__dirname,'../.work/vision/StageVision')
function bindVision(win,bind){
  let active
  function stop(reason){
    if(!active)return
    active.error=reason
    active.child.kill('SIGKILL')
  }
  win.once('closed',()=>stop('cancelled'))
  bind('vision-stop',id=>{if(active?.id===id)stop('cancelled')})
  bind('vision',async request=>{
    const {id,mode,locale,input}=request??{}
    if(!['cutout','text'].includes(mode)||typeof id!=='string'||id.length>90||!id||
      !(input instanceof Uint8Array)||!input.length||input.byteLength>64*1024*1024)return {error:'size'}
    if(active)return {error:'busy'}
    return new Promise(resolve=>{
      const child=spawn(program(),[mode,locale==='ru'?'ru':'en'],{stdio:['pipe','pipe','ignore'],env:{PATH:'/usr/bin:/bin',HOME:app.getPath('home'),TMPDIR:app.getPath('temp')}})
      const task={id,child,error:null}
      active=task
      const end=setTimeout(()=>{if(active===task)stop('timeout')},120000)
      const chunks=[]
      let size=0
      child.stdout.on('data',bytes=>{
        size+=bytes.length
        if(size>(mode==='cutout'?96:3)*1024*1024){
          if(active===task)stop('size')
        }else chunks.push(bytes)
      })
      child.stdin.on('error',()=>{})
      child.on('error',()=>{task.error='unavailable'})
      child.on('close',status=>{
        clearTimeout(end)
        if(active===task)active=undefined
        if(task.error||status!==0||!size){resolve({error:task.error||(status===2?'empty':'unavailable')});return}
        const bytes=Buffer.concat(chunks,size)
        resolve(mode==='text'?{json:bytes.toString('utf8')}:{png:bytes})
      })
      child.stdin.end(input)
    })
  })
}
module.exports={bindVision}
