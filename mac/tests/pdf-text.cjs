'use strict'
const {launch,tmp}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const {setTimeout:pause}=require('node:timers/promises')
const {unzipSync}=require('../../engine/node_modules/fflate')
const {mkdtempSync,readFileSync,statSync,writeFileSync}=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const sharp=require('../../engine/tools/generate/brand/node_modules/sharp')

// A generated PDF with visible, covered, partially covered, clipped and rotated text. No dependency on an office installation.
function fixture(){
 const commands=[
   '1 1 1 rg 0 0 960 540 re f',
   '0.1 0.3 0.8 rg 0 0 240 540 re f',
   '1 1 1 rg BT /T 48 Tf 42 430 Td (2026) Tj ET',
   '0.8 0.2 0.1 rg BT /T 56 Tf 302 382 Td (Project Aurora) Tj ET',
   '0 0 0 rg BT /F 22 Tf 303 330 Td (Chapter 01) Tj ET',
   '0 0 0 rg BT /F 22 Tf 303 290 Td (Covered) Tj ET',
   '0.35 0.35 0.35 rg 294 280 340 40 re f',
   '0 0 0 rg BT /F 22 Tf 303 152 Td (Report-Secret-Aurora) Tj ET',
   '0 0 0 rg 373 144 72 35 re f',
   'q 0 0 0 rg 0 0 960 540 re 379 89 74 40 re W* n BT /F 22 Tf 303 100 Td (Project-Hidden-Demo) Tj ET Q',
   '0 0 0 rg BT /F 22 Tf 3 Tr 303 210 Td (Invisible) Tj ET',
   '0.2 0.6 0.1 rg BT /F 24 Tf 0 Tr 0 1 -1 0 865 90 Tm (Artwork) Tj ET',
   '0.8 0.2 0.1 rg 302 356 m 702 356 l 702 361 l 302 361 l f'
 ].join('\n')+'\n'
 const objects=[
   '<< /Type /Catalog /Pages 2 0 R >>',
   '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
   '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 960 540] /Resources << /Font << /F 4 0 R /T 5 0 R >> >> /Contents 6 0 R >>',
   '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
   '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
   '<< /Length '+commands.length+' >>\nstream\n'+commands+'endstream'
 ]
 let pdf='%PDF-1.6\n'
 const offsets=[]
 for(const [i,obj] of objects.entries()){
   offsets.push(pdf.length)
   pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'
 }
 const xref=pdf.length
 pdf+='xref\n0 7\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n'
 return Buffer.from(pdf)
}
async function run(){
 const h=await launch({name:'pdf-text',locale:'ru',packaged:process.argv.includes('--release')})
 const {win,app,menu,id,saveTo,openFile,errors,shot,network,finish}=h
 const folder=mkdtempSync(path.join(tmp,'pdf-text-'))
 const one=path.join(folder,'Aurora.pdf'),two=path.join(folder,'Из Stage.pdf'),copy=path.join(folder,'Aurora.deck')
 const count=n=>win.waitForFunction(n=>document.querySelectorAll('[data-slide-id]').length===n,n)
 async function save(file,label){
   await saveTo(file)
   await menu(label)
   for(let i=0;i<130&&!statSync(file,{throwIfNoEntry:false})?.size;i++)await pause(70)
   console.log(file,statSync(file).size)
   await pause(450)
 }
 async function place(file,n){
   await menu('Import PDF pages…')
   await id('pdf-picker').setInputFiles(file)
   await id('pdf-editable').check()
   await win.locator('[role="dialog"] img').first().waitFor()
   await pause(300)
   if(n===1)await shot('pdf-choice')
   await id('pdf-insert').click()
   await id('pdf-insert').waitFor({state:'hidden',timeout:15000})
   await count(n)
   await pause(420)
 }
 async function inspect(){
   return JSON.parse(await execute(h,"console.log(JSON.stringify(figma.getSlideGrid().flat().map(slide=>slide.children.map(n=>({s:n.characters,t:n.type,size:n.fontSize,font:n.fontName,x:n.x,y:n.y,color:n.fills[0]?.color})))))"))
 }
 try{
    win.setDefaultTimeout(7500)
    await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(1320,900)})
    await id('slide-background').waitFor({timeout:20000})
    writeFileSync(one,fixture())
    await place(one,1)
    await shot('pdf-text')
    const rows=await inspect()
    console.log(JSON.stringify(rows).slice(0,1250))
    assert(!JSON.stringify(rows).match(/Secret|Hidden/),'Partial coverage or internal clip exposed hidden text')
    assert.deepEqual(rows[0].map(n=>n.t==='TEXT'?n.s:n.t),['RECTANGLE','2026','Project Aurora','Chapter 01'])
    const title=rows[0][2]
    assert.equal(title.font.style,'Bold')
    assert.ok(Math.abs(title.size-112)<8)
    assert.ok(Math.abs(title.x-604)<2)
    assert.ok(Math.abs(title.color.r-.8)<.03)
    const source=path.join(folder,'Base.deck')
    await save(source,'Save as…')
    const files=unzipSync(readFileSync(source))
    const paper=sharp(Object.entries(files).find(([name,data])=>name.startsWith('images/')&&data.length)[1])
    const dims=await paper.metadata()
    const colors=await paper.ensureAlpha().raw().toBuffer()
    const sample=(x,y)=>{const index=(Math.round(dims.height*y/540)*dims.width+Math.round(dims.width*x/960))*4;return [...colors.subarray(index,index+3)]}
    let pixels=0,rotated=0
    for(let y=93;y<173;y++)for(let x=275;x<847;x++)if(sample(x,y)[1]<230)pixels++
    for(let y=321;y<455;y++)for(let x=827;x<893;x++)if(sample(x,y)[0]<210)rotated++
    assert.equal(pixels,0,'No duplicate title in the picture')
    assert.ok(rotated>20,'Rotated text left in the original artwork')
    assert.ok(sample(310,242).every(v=>v>80&&v<100))
    await menu('Undo')
    await pause(200)
    assert.equal((await inspect())[0].length,0)
    await menu('Redo')
    await pause(250)
    await execute(h,"const target=stage.currentSlide.children[2];await figma.loadFontAsync(target.fontName);target.characters='Северное сияние';console.log(target.characters)")
    await shot('pdf-text-edited')
    await save(two,'Export PDF…')
    await place(two,2)
    const next=await inspect()
    console.log('Second import',JSON.stringify(next[1]).slice(0,550))
    assert.ok(next[1].some(n=>n.s==='Северное сияние'))
    await save(copy,'Save as…')
    await menu('Close tab')
    await id('stage-example').waitFor()
    await openFile(copy)
    await count(2)
    await pause(250)
    const after=await inspect()
    assert.deepEqual(after.map(row=>row.map(n=>n.t==='TEXT'?n.s:n.t)),next.map(row=>row.map(n=>n.t==='TEXT'?n.s:n.t)))
    assert.deepEqual(errors,[])
    assert.deepEqual(network,[])
    console.log('PDF layers, RGB, hidden and rotated text, clean artwork, Cyrillic editing, undo and .deck roundtrip passed')
 }catch(error){console.log((await win.locator('body').innerText()).slice(-800));await shot('pdf-text-failed').catch(()=>{});throw error}
 finally{await finish()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
