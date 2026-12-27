'use strict'
const {launch,tmp}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const {unzipSync}=require('../../engine/node_modules/fflate')
const {mkdtempSync,readFileSync,statSync}=require('node:fs')
const {setTimeout:pause}=require('node:timers/promises')
const assert=require('node:assert/strict')
const path=require('node:path')
const folder=mkdtempSync(path.join(tmp,'range-'))
const make=`const slides=[stage.currentSlide]
for(let i=1;i<5;i++)slides.push(figma.createSlide())
await figma.loadFontAsync({family:'Inter',style:'Bold'})
const colors=['#321947','#f59f09','#008e87','#eb553d','#272524']
for(const [i,s] of slides.entries()){
 s.name='Leaf '+(i+1)
 s.fills=[figma.util.solidPaint(colors[i])]
 const title=figma.createText()
 s.appendChild(title);title.fontName={family:'Inter',style:'Bold'}
 title.characters='LEAF '+(i+1);title.fontSize=190
 title.x=220;title.y=280
 title.fills=[figma.util.solidPaint('#FFFFFF')]
 if(i===3)stage.setLink(title,slides[0])
 if(i===0)stage.setLink(title,slides[4])
 if(i===2)stage.setLink(title,'https://example.org/stage')
 stage.setNotes(s,'PRIVATE_NOTE_'+(i+1))
 if(i===1)s.isSkippedSlide=true
}
stage.setCurrentSlide(slides[0])
figma.currentPage.selection=[slides[0]]
console.log('made')`
const inspect=`console.log(JSON.stringify(figma.getSlideGrid().flat().map(s=>[s.id,s.name,s.isSkippedSlide,s.children[0]?.characters])))`
async function run(){
 const h=await launch({name:'range',packaged:process.argv.includes('--release'),locale:process.argv.includes('--en')?'en-US':'ru'})
 const {app,win,id,saveTo,errors,network,finish,shot}=h
 const by=(key,v)=>win.locator('[data-range-'+key+'="'+v+'"]')
 const order=async()=>await id('range-order').innerText()
 const open=async()=>{
    await id('deck-share').click()
    await id('share-range').click()
    await id('range-dialog').waitFor()
    await pause(225)
 }
 const choose=async f=>{await by('format',f).click()}
 const save=async name=>{
   const dest=path.join(folder,name)
   await saveTo(dest)
   await id('range-export').click()
   await id('range-dialog').waitFor({state:'hidden'})
   for(let i=0;i<130&&!statSync(dest,{throwIfNoEntry:false})?.size;i++)await pause(60)
   const output=readFileSync(dest)
   console.log(name,output.byteLength)
   await pause(250)
   return output
 }
 const range=async()=>{await open();await by('mode','custom').click();await id('range-input').fill('4, 1–3, 4');assert.equal(await order(),'4, 1, 3')}
 console.log('Folder',folder)
 try{
   win.setDefaultTimeout(5800)
   await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(1320,900)})
   await id('deck-tools').waitFor({timeout:20000})
   await pause(260)
   await execute(h,make)
   const before=await execute(h,inspect)
   console.log('Original',before)
   await open()
   await id('range-back').click()
   await id('share-range').click()
   await by('mode','all').click()
   assert.equal(await order(),'1, 3–5')
   await by('mode','current').click()
   assert.equal(await order(),'1')
   await by('mode','selected').click()
   assert.equal(await order(),'1')
   await by('mode','custom').click()
   await id('range-input').fill('5—0, 1')
   assert(await id('range-export').isDisabled())
   await id('range-clear').click()
   for(const i of [4,1,3])await by('slide',i).click()
   assert.equal(await order(),'4, 1, 3')
   await choose('png')
   await id('range-scale').selectOption({label:'0.5×'})
   await pause(220)
   await shot('range-png')
   const png=unzipSync(await save('Partial.zip'))
   const names=Object.keys(png)
   console.log('PNG names',names)
   assert.equal(names.length,3)
   for(const [i,n] of [4,1,3].entries()){
      assert(names[i].startsWith('0'+(i+1)+' · Leaf '+n),names[i])
      const bytes=Buffer.from(png[names[i]])
      assert.equal(bytes.readUInt32BE(16),960)
      assert.equal(bytes.readUInt32BE(20),540)
   }
   if(!process.argv.includes('--png-only')){
     await range()
     await choose('pptx')
     assert(!await id('range-notes').isChecked())
     await shot('range-pptx')
     const office=unzipSync(await save('Partial.pptx'))
     const xml=key=>Buffer.from(office['ppt/slides/'+key]).toString()
     for(const [i,n] of [4,1,3].entries())assert(xml('slide'+(i+1)+'.xml').includes('LEAF '+n))
     assert(!office['ppt/slides/slide4.xml'])
     assert(!Object.values(office).some(b=>Buffer.from(b).includes('PRIVATE_NOTE')))
     assert.match(xml('_rels/slide1.xml.rels'),/slide2\.xml/)
     assert.doesNotMatch(xml('slide2.xml'),/ppaction:\/\/hlinksldjump/)
     await range()
     await choose('pptx')
     await id('range-hidden').check()
     await id('range-notes').check()
     assert.equal(await order(),'4, 1–3')
     const withNotes=unzipSync(await save('Notes.pptx'))
     assert(withNotes['ppt/slides/slide4.xml'])
     assert.match(Buffer.from(withNotes['ppt/slides/slide3.xml']).toString(),/show="(?:0|false)"/)
     assert.match(Buffer.from(withNotes['ppt/notesSlides/notesSlide1.xml']).toString(),/PRIVATE_NOTE_4/)
     assert(!Object.values(withNotes).some(b=>Buffer.from(b).includes('PRIVATE_NOTE_5')))
     await range()
     await choose('pdf')
     const pdf=await save('Selected.pdf')
     const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs')
     const loading=pdfjs.getDocument({data:new Uint8Array(pdf),disableFontFace:true,useSystemFonts:true,isEvalSupported:false})
     try{
        const doc=await loading.promise
        assert.equal(doc.numPages,3)
        const pages=await Promise.all([1,2,3].map(n=>doc.getPage(n)))
        const links=await Promise.all(pages.map(page=>page.getAnnotations()))
        console.log('PDF links',JSON.stringify(links.map(ann=>ann.map(a=>[a.dest,a.url]))))
        if(process.argv.includes('--links')){
          const jump=links[0].find(a=>a.dest)
          assert(jump)
          assert.equal(await doc.getPageIndex(jump.dest[0]),1)
          assert.equal(links[1].length,0)
          assert(links[2].some(a=>a.url==='https://example.org/stage'))
        }
     }finally{await loading.destroy()}
   }
   assert.equal(await execute(h,inspect),before)
   assert.deepEqual(errors,[]);assert.deepEqual(network,[])
   console.log('PASS custom range in share, export order, skipped slides, input errors, document preserved')
 }catch(err){
   console.log((await win.locator('body').innerText()).slice(-640));await shot('range-error');throw err
 }finally{await finish()}
}
run().catch(err=>{console.error(err);process.exitCode=1})
