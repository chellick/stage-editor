'use strict'
const {readFileSync}=require('node:fs')
const {resolve,join}=require('node:path')
const assert=require('node:assert/strict')
const {fontLibrary}=require('../font-library.cjs')
async function check(){
  const folder=resolve(__dirname,process.argv.includes('--release')?'../../release/Stage.app/Contents/Resources/Fonts':'../../.work/gf/packed')
  const kit=fontLibrary(folder)
  const list=await (await kit.route('/stage-fonts/catalog.json','GET')).json()
  const files=list.flatMap(row=>row.files)
  assert.ok(list.length>=1800)
  assert.equal(new Set(list.map(item=>item.family)).size,list.length)
  assert.equal(files.length,JSON.parse(readFileSync(join(folder,'index.json'),'utf8')).length)
  assert.equal((await kit.route('/stage-fonts/../package.json','GET')).status,404)
  assert.equal((await kit.route('/stage-fonts/50000.ttf','GET')).status,404)
  assert.equal((await kit.route('/stage-fonts/0.ttf','HEAD')).body,null)
  const start=Date.now()
  let total=0
  for(let i=0;i<files.length;i+=5){
    await Promise.all(files.slice(i,i+5).map(async file=>{
      const response=await kit.route(file.path,'GET')
      assert.equal(response.status,200,file.path)
      const buffer=Buffer.from(await response.arrayBuffer())
      assert.equal(buffer.length,file.size)
      assert.ok([65536,0x4F54544F,0x74727565].includes(buffer.readUInt32BE(0)))
      total+=buffer.length
    }))
  }
  await kit.close()
  console.log('Verified all packed Google fonts',list.length,'families',files.length,'files',total,'original bytes',Date.now()-start,'ms')
}
check().catch(error=>{console.error(error);process.exitCode=1})
