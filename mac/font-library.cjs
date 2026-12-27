'use strict'
// A path never comes from the network. The public route accepts only an opaque
// decimal index into the read-only, build-time catalogue.
const fs=require('node:fs/promises')
const path=require('node:path')
const {promisify}=require('node:util')
const {inflateRaw}=require('node:zlib')
const {createHash}=require('node:crypto')
const unpack=promisify(inflateRaw)
const LIMIT=64*1024*1024
const CHECKSUM=/^[0-9a-f]{64}$/
function fontLibrary(dir) {
  let opened
  let catalog
  async function load(){
    const table=JSON.parse(await fs.readFile(path.join(dir,'index.json'),'utf8'))
    if(!Array.isArray(table)||table.length>50000)throw Error('Invalid font library')
    const pack=await fs.open(path.join(dir,'type.bin'),'r')
    const {size}=await pack.stat()
    return {pack,table,size}
  }
  async function read(id) {
    const {pack,table,size}=await (opened??=load())
    const entry=table[id]
    if(!Array.isArray(entry))return null
    const [offset,length,original,digest]=entry
    if(![offset,length,original].every(Number.isSafeInteger)||offset<0||length<=0||length>LIMIT||
       original<=0||original>LIMIT||offset+length>size||typeof digest!=='string'||!CHECKSUM.test(digest))return null
    const buffer=Buffer.alloc(length)
    let cursor=0
    while(cursor<length){
      const {bytesRead}=await pack.read(buffer,cursor,length-cursor,offset+cursor)
      if(!bytesRead)throw Error('Incomplete font file')
      cursor+=bytesRead
    }
    const result=await unpack(buffer,{maxOutputLength:original})
    if(result.length!==original||createHash('sha256').update(result).digest('hex')!==digest)throw Error('Invalid font')
    return result
  }
  async function route(url,method){
    let bytes
    const json=url==='/stage-fonts/catalog.json'
    try {
      if(json)bytes=await (catalog??=fs.readFile(path.join(dir,'catalog.json')))
      else{
        const match=/^\/stage-fonts\/(0|[1-9]\d{0,4})\.ttf$/.exec(url)
        if(match)bytes=await read(Number(match[1]))
      }
    }catch(error){
      if(json&&error.code==='ENOENT')bytes=Buffer.from('[]')
    }
    if(!bytes)return new Response(null,{status:404})
    return new Response(method==='HEAD'?null:bytes,{headers:{
      'Content-Type':json?'application/json; charset=utf-8':'font/ttf',
      'Content-Length':String(bytes.length),
      'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'
    }})
  }
  return {route,read,async close(){if(opened)await (await opened).pack.close()}}
}
module.exports={fontLibrary}
