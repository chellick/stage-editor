'use strict'
// A local compatibility check for small .deck fixtures. Input is copied before
// launching the editor. Only structural counts and an inserted probe are reported.
const assert=require('node:assert/strict')
const {mkdtempSync,statSync,readFileSync,copyFileSync}=require('node:fs')
const {setTimeout:pause}=require('node:timers/promises')
const path=require('node:path')
const {launch,tmp,root}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const fixtures=process.argv.slice(2).filter(s=>!s.startsWith('--'))
const runId='Stage compatibility check'
const inspect=`
const ordered=figma.getSlideGrid().flat()
const pages=ordered.map(s=>{
  const count={}
  const queue=s.children.slice()
  while(queue.length){
    const n=queue.pop()
    count[n.type]=(count[n.type]||0)+1
    if(n.children)queue.push(...n.children)
  }
  return {size:[s.width,s.height],type:stage.getTransition(s)?.style,skipped:s.isSkippedSlide,count}
})
console.log(JSON.stringify({pages,verified:stage.getNotes(ordered[0])==='Stage compatibility check'}))
`
async function test(source,index){
 const dir=mkdtempSync(path.join(tmp,'compat-'))
 assert.equal(path.extname(source).toLowerCase(),'.deck')
 const before=readFileSync(source)
 const input=path.join(dir,'source.deck'),output=path.join(dir,'output.deck')
 copyFileSync(source,input)
 const h=await launch({name:'compat-'+index,packaged:process.argv.includes('--release')})
 const {win,id,app,openFile,menu,saveTo,finish,errors,network}=h
 const observed=async()=>JSON.parse(await execute(h,inspect))
 try{
   win.setDefaultTimeout(7500)
   await app.evaluate(({app})=>{app.addRecentDocument=()=>{}})
   await id('deck-tools').waitFor({timeout:18000})
   await menu('Close tab')
   await id('stage-example').waitFor()
   await openFile(input)
   await id('deck-tools').waitFor()
   await win.locator('[data-slide-id]').first().waitFor()
   await pause(475)
   const document=await observed()
   assert(document.pages.length)
   await execute(h,"stage.setNotes(figma.getSlideGrid().flat()[0],"+JSON.stringify(runId)+"); console.log('OK')")
   await saveTo(output)
   await menu('Save as…')
   for(let i=0;i<180&&!statSync(output,{throwIfNoEntry:false})?.size;i++)await pause(60)
   assert(statSync(output).size>0)
   await pause(190)
   await menu('Close tab')
   await id('stage-example').waitFor()
   await openFile(output)
   await id('deck-tools').waitFor()
   await win.locator('[data-slide-id]').first().waitFor()
   await pause(480)
   const reopened=await observed()
   assert.deepEqual(reopened.pages,document.pages)
   assert(reopened.verified)
   assert(readFileSync(input).equals(before))
   assert(readFileSync(source).equals(before))
   assert.deepEqual(errors,[]);assert.deepEqual(network,[])
   const layers=document.pages.reduce((n,p)=>n+Object.values(p.count).reduce((a,b)=>a+b,0),0)
   console.log('PASS',index,'slides',document.pages.length,'layers',layers,'transitions',document.pages.filter(p=>p.type).length,'output bytes',statSync(output).size,'notes, dimensions, type counts, original preserved')
 }finally{await finish()}
}
async function run(){
 if(!fixtures.length)fixtures.push(path.join(root,'engine/public/Orbit.deck'))
 for(const [i,name] of fixtures.entries())await test(path.resolve(name),i+1)
}
run().catch(e=>{console.error(e);process.exitCode=1})
