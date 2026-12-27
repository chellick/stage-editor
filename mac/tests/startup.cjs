'use strict'
const {launch,tmp}=require('./harness.cjs')
const {writeFileSync}=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const results=[]
const probe=process.argv.includes('--probe')
const rounded=n=>Math.round(n)
async function run(){
 const {app,id,start,errors,network,finish,win}=await launch({name:'startup',probe,packaged:!process.argv.includes('--dev')})
 const windowFound=Date.now()-start
 try{
    await id('deck-tools').waitFor({timeout:30000})
    const toolbar=Date.now()-start
    const rendered=await win.evaluate(async()=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      const nav=performance.getEntriesByType('navigation')[0]
      return {origin:performance.timeOrigin,paint:performance.getEntriesByType('paint')[0]?.startTime,dom:nav?.domContentLoadedEventEnd,
        interactive:nav?.domInteractive,frame:performance.now(),
        bytes:performance.getEntriesByType('resource').reduce((n,r)=>n+r.decodedBodySize,0)}
    })
    const metrics=await app.evaluate(({app})=>({uptime:process.uptime(),stamp:Date.now(),services:app.getAppMetrics().map(m=>({name:m.type,start:m.creationTime,resident:m.memory.workingSetSize}))}))
    const row={windowFound,toolbar,ready:Date.now()-start,main:rounded(metrics.stamp-start-1000*metrics.uptime),documentStart:rounded(rendered.origin-start),
       dom:rounded(rendered.dom),firstPaint:rounded(rendered.paint),frame:rounded(rendered.frame),resources:rendered.bytes,
       processes:metrics.services.map(m=>[m.name,rounded(m.start-start),rounded(m.resident/1024)])}
    results.push(row);console.log(JSON.stringify(row))
    assert.deepEqual(network,[])
    assert.deepEqual(errors,[])
 }finally{await finish()}
}
;(async()=>{
 const repeat=process.argv.includes('--once')?1:3
 for(let i=0;i<repeat;i++)await run()
 writeFileSync(path.join(tmp,probe?'startup-probe.json':process.argv.includes('--dev')?'startup-dev.json':'startup.json'),JSON.stringify(results,null,2))
})().catch(err=>{console.error(err);process.exitCode=1})
