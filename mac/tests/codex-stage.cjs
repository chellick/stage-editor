'use strict'
// Test the native Codex app-server MCP router with an isolated home, no model
// turn and a private Stage profile. Never open or inspect the user's slides.
const {launch,root}=require('./harness.cjs')
const assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const path=require('node:path')
const fs=require('node:fs')
const {createInterface}=require('node:readline')
const {setTimeout:pause}=require('node:timers/promises')
async function run(){
 const config=JSON.parse(execFileSync('codex',['mcp','get','stage','--json'],{encoding:'utf8'}))
 assert.ok(config.enabled)
 const {transport}=config
 assert.equal(transport.type,'stdio')
 assert.deepEqual(transport.args,[path.join(root,'release/Stage-MCP.cjs')])
 assert.equal(fs.realpathSync(transport.command),fs.realpathSync(process.execPath))
 const h=await launch({name:'codex-stage',packaged:process.argv.includes('--release'),locale:'ru'})
 let child
 try{
   await h.app.evaluate(({app})=>app.hide())
   await h.id('deck-tools').waitFor({timeout:35000})
   await pause(280)
   const home=fs.mkdtempSync(path.join(h.profile,'codex-smoke-'))
   const args=[...transport.args,'--profile='+h.profile]
   fs.writeFileSync(path.join(home,'config.toml'),[
     'check_for_update_on_startup = false','[mcp_servers.stage]',
     'command = '+JSON.stringify(transport.command),'args = '+JSON.stringify(args)
   ].join('\n'))
   child=spawn('codex',['app-server','--disable','apps'],{cwd:home,env:{PATH:process.env.PATH,HOME:home,CODEX_HOME:home,LANG:'en_US.UTF-8',RUST_LOG:'error'}})
   const pending=new Map()
   let counter=0
   function send(msg){child.stdin.write(JSON.stringify(msg)+'\n')}
   function rpc(method,params){
     return new Promise((resolve,reject)=>{
       const id=++counter
       const timeout=setTimeout(()=>reject(Error(method+' timeout')),24000)
       pending.set(id,message=>{
          clearTimeout(timeout)
          if(message.error)reject(Error(method+' '+message.error.message))
          else resolve(message.result)
       })
       send({method,id,params})
     })
   }
   createInterface({input:child.stdout}).on('line',line=>{
     const message=JSON.parse(line)
     if(!message.method&&pending.has(message.id)){
       pending.get(message.id)(message)
       pending.delete(message.id)
     }
   })
   child.stderr.resume()
   await rpc('initialize',{clientInfo:{name:'stage-test',version:'1.0.5'},capabilities:{experimentalApi:true}})
   send({method:'initialized'})
   const list=await rpc('mcpServerStatus/list',{})
   const service=list.data.find(item=>item.name==='stage')
   console.log('Registered with Codex',Object.keys(service?.tools??{}))
   assert.equal(Object.keys(service?.tools??{}).length,7)
   const {thread}=await rpc('thread/start',{cwd:home,ephemeral:true,sandbox:'read-only'})
   async function call(tool,args){
     const result=await rpc('mcpServer/tool/call',{threadId:thread.id,server:'stage',tool,arguments:args})
     if(result.isError)throw Error(result.content[0].text)
     return JSON.parse(result.content[0].text)
   }
   const deck=await call('get_deck',{})
   assert.equal(deck.slides.length,1)
   const at={document:deck.document,slideId:deck.activeSlideId}
   await call('insert_slides',{...at,slides:[{title:'Проверка из Codex',body:'Открытая презентация',layout:'cover'}]})
   const slide=await call('read_slide',at)
   assert.ok(slide.layers.some(layer=>layer.text==='Проверка из Codex'))
   console.log('PASS Codex app-server → Stage on synthetic document. No model turn.')
 }finally{
   child?.stdin.end()
   child?.kill()
   await h.finish()
 }
}
run().catch(error=>{console.error(error);process.exitCode=1})
