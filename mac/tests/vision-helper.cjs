'use strict'
const {readFileSync}=require('node:fs')
const {spawnSync}=require('node:child_process')
const path=require('node:path')
const sharp=require('../../engine/tools/generate/brand/node_modules/sharp')
const root=path.resolve(__dirname,'../..')
const binary=path.resolve(root,process.argv.includes('--release')?'release/Stage.app/Contents/Helpers/StageVision':'.work/vision/StageVision')
async function run(){
 const tests=process.argv.filter(s=>['text','cutout'].includes(s))
 let failed=0
 for(const name of tests.length?tests:['cutout','text']){
  const input=readFileSync(path.join(root,name==='text'?'mac/tests/fixtures/recognize.png':'engine/public/orbit-cover.jpg'))
  const start=Date.now()
  const result=spawnSync(binary,[name,'ru'],{input,timeout:38000,killSignal:'SIGKILL',maxBuffer:48*1024*1024})
  console.log(name,Date.now()-start,'ms,',result.status,result.error?.message??'',result.stdout?.length,result.stderr?.toString('utf8').slice(-260))
  if(result.status!==0){failed++;continue}
  if(name==='text'){
    const lines=JSON.parse(result.stdout.toString('utf-8'))
    console.log(lines.length,lines.slice(0,20).map(l=>l.text).join(' '))
    if(!lines.some(l=>/[а-яё]{3}/i.test(l.text)))failed++
  }else{
    const img=sharp(result.stdout)
    const {channels}=await img.stats()
    if(channels.length!==4||channels[3].min>20||channels[3].max<230)failed++
    console.log('alpha',channels[3]?.min,channels[3]?.max)
  }
 }
 if(failed)process.exitCode=1
}
run().catch(e=>{console.error(e);process.exitCode=1})
