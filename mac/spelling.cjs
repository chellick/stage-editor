'use strict'
const {app}=require('electron')
const {spawn}=require('node:child_process')
const path=require('node:path')
const program=()=>app.isPackaged?path.join(process.resourcesPath,'..','Helpers','StageSpelling'):path.resolve(__dirname,'../.work/spelling/StageSpelling')
const word=/^\p{L}[\p{L}\p{M}'’]{0,126}\p{L}$/u
function bindSpelling(win,bind){
  let active
  function stop(){
    if(active)active.kill('SIGKILL')
  }
  win.once('closed',stop)
  bind('spelling-stop',stop)
  bind('spelling',async payload=>{
    const {words,language}=payload??{}
    if(!Array.isArray(words)||words.length>20000||
        !words.every(w=>typeof w==='string'&&w.length<=128&&word.test(w))||
        typeof language!=='string'||!/^(auto|[a-z]{2}(?:_[A-Z]{2})?)$/.test(language))return
    const input=Buffer.from(JSON.stringify({words,language}))
    if(input.length>4*1024*1024)return
    stop()
    return new Promise(resolve=>{
      const child=spawn(program(),[],{stdio:['pipe','pipe','ignore'],env:{PATH:'/usr/bin:/bin',HOME:app.getPath('home'),TMPDIR:app.getPath('temp')}})
      active=child
      const end=setTimeout(()=>child.kill('SIGKILL'),30000)
      const chunks=[]
      let size=0
      child.stdout.on('data',bytes=>{
        size+=bytes.length
        if(size>4*1024*1024)child.kill('SIGKILL')
        else chunks.push(bytes)
      })
      child.stdin.on('error',()=>{})
      child.on('error',()=>resolve())
      child.on('close',status=>{
        clearTimeout(end)
        if(active===child)active=undefined
        resolve(status===0&&size&&size<=4*1024*1024?Buffer.concat(chunks).toString('utf8'):undefined)
      })
      child.stdin.end(input)
    })
  })
}
module.exports={bindSpelling}
