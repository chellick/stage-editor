'use strict'
const {Server}=require('../../engine/packages/mcp/node_modules/@modelcontextprotocol/server/dist/index.cjs')
const {StdioServerTransport}=require('../../engine/packages/mcp/node_modules/@modelcontextprotocol/server/dist/stdio.cjs')
const {tools,allowed}=require('./tools.cjs')
const net=require('node:net')
const path=require('node:path')
const os=require('node:os')
const fs=require('node:fs/promises')
const profile=process.argv.find(arg=>arg.startsWith('--profile='))?.slice(10)??path.join(os.homedir(),'Library/Application Support/Stage Slides')
const socket=path.join(profile,'Codex','stage.sock')
const offline='Open Stage 1.0.5 or later on this Mac and enable Settings → MCP.'
async function request(name,args){
  if(!allowed(name,args))throw Error('Unknown Stage tool or invalid arguments. Check tools/list.')
  const payload=JSON.stringify({name,args})+'\n'
  if(Buffer.byteLength(payload)>512*1024)throw Error('Split the request into smaller edits.')
  const stat=await fs.lstat(socket).catch(()=>null)
  if(!stat?.isSocket()||stat.uid!==process.getuid()||(stat.mode&0o077)!==0)throw Error(offline)
  return new Promise((resolve,reject)=>{
    const client=net.connect(socket)
    let buffer=''
    client.setEncoding('utf8')
    client.setTimeout(30000,()=>client.destroy(Error('Timed out. Check the slide before retrying.')))
    client.on('connect',()=>client.write(payload))
    client.on('data',data=>{
      buffer+=data
      if(buffer.length>12*1024*1024)client.destroy(Error('Slide response too large.'))
    })
    client.on('error',err=>reject(err.code?Error(offline):err))
    client.on('end',()=>{
      try{
        const reply=JSON.parse(buffer)
        if(reply.error)reject(Error(reply.error))
        else resolve(reply.result)
      }catch{reject(Error('Stage disconnected. Check the document before retrying.'))}
    })
  })
}
async function run(){
  if(process.argv[2]==='--call'){
    let data=''
    process.stdin.setEncoding('utf8')
    for await(const part of process.stdin)data+=part
    console.log(JSON.stringify(await request(process.argv[3],JSON.parse(data||'{}'))))
    return
  }
  const server=new Server({name:'stage',version:'1.0.5'},{capabilities:{tools:{}}})
  server.setRequestHandler('tools/list',()=>({tools}))
  server.setRequestHandler('tools/call',async ({params})=>{
    try{
      const data=await request(params.name,params.arguments??{})
      if(params.name==='preview_slide')return {content:[{type:'image',mimeType:'image/png',data:data.png}]}
      return {content:[{type:'text',text:JSON.stringify(data)}]}
    }catch(error){return {isError:true,content:[{type:'text',text:error.message}]}}
  })
  await server.connect(new StdioServerTransport())
}
run().catch(error=>{console.error(error.message);process.exitCode=1})
