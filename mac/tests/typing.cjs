'use strict'
const assert=require('node:assert/strict')
const {writeFileSync}=require('node:fs')
const {launch,tmp}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const probe=process.argv.includes('--probe')
async function run(){
 const h=await launch({probe,packaged:probe||process.argv.includes('--release'),name:'typing',locale:'ru'})
 const {app,win,id,finish,errors}=h
 try{
  await id('deck-tools').waitFor({timeout:40000})
  await app.evaluate(({app,BrowserWindow,Menu})=>{
    const main=BrowserWindow.getAllWindows()[0]
    main.setContentSize(1320,900)
    Menu.getApplicationMenu().getMenuItemById('theme-dark').click({},main)
    app.hide()
  })
  const long=process.argv.includes('--long')
  await execute(h,`const name={family:'Inter',style:'SemiBold'}
    await figma.loadFontAsync(name)
    ${process.argv.includes('--busy')?`for(let i=0;i<320;i++){
      const box=figma.createRectangle();box.resize(24,18);box.x=45*(i%40);box.y=25*Math.floor(i/40)
    }`:''}
    const layer=figma.createText()
    layer.fontName=name
    layer.characters='Слайды'
    layer.fontSize=${long?50:190}
    ${long?"layer.textAutoResize='HEIGHT';layer.resize(1430,600);layer.characters+=' Работа над проектом и новые слайды для показа.'.repeat(45)":""}
    layer.x=220
    layer.y=330
    figma.currentPage.selection=[layer]
    console.log('Text')`)
  await id('font-face').waitFor()
  await win.waitForTimeout(420)
  const thumbnail=win.locator('[data-slide-id] img[src^="blob:"]').first()
  await thumbnail.waitFor({timeout:4000})
  const original=await thumbnail.getAttribute('src')
  await win.mouse.dblclick(409,353)
  await win.keyboard.press('Meta+ArrowRight')
  await win.waitForTimeout(230)
  await win.evaluate(()=>{
    const stats={times:[],sync:[],frame:[],gaps:[],keys:[]}
    window.typingMetrics=stats
    document.addEventListener('keydown',()=>stats.keys.push(performance.now()),true)
    document.addEventListener('input',()=>{
      const start=performance.now()
      stats.times.push(start)
      requestAnimationFrame(()=>stats.frame.push(performance.now()-start))
    },true)
    document.addEventListener('input',()=>stats.sync.push(performance.now()-stats.times.at(-1)))
    let last=performance.now()
    const tick=()=>{const t=performance.now();stats.gaps.push(t-last);last=t;requestAnimationFrame(tick)}
    requestAnimationFrame(tick)
  })
  const profile=process.argv.includes('--cpu')
  const client=await win.context().newCDPSession(win)
  if(profile){await client.send('Profiler.enable');await client.send('Profiler.start')}
  const phrase='typing test 0123456789'
  const started=Date.now()
  await win.keyboard.type(phrase,{delay:24})
  await win.keyboard.insertText('Привет')
  const duration=Date.now()-started
  await win.waitForTimeout(280)
  if(profile){
    const data=(await client.send('Profiler.stop')).profile
    writeFileSync(tmp+'/typing.cpuprofile',JSON.stringify(data))
  }
  const metrics=await win.evaluate(()=>window.typingMetrics)
  const show=xs=>{
    const sorted=xs.toSorted((a,b)=>a-b)
    return [.5,.95,1].map(q=>Math.round(sorted[Math.ceil(sorted.length*q)-1]*10)/10)
  }
  console.log({duration,events:metrics.times.length,handlerMs:show(metrics.sync),nextFrameMs:show(metrics.frame),rafInterval:show(metrics.gaps)})
  assert.equal(metrics.times.length,phrase.length+1)
  if(!process.argv.includes('--baseline'))assert.equal(await thumbnail.getAttribute('src'),original,'Do not redraw the slide thumbnail during typing')
  await win.keyboard.press('Backspace')
  await win.keyboard.insertText('т')
  await win.keyboard.press('Escape')
  await win.waitForFunction(src=>{
    const next=document.querySelector('[data-slide-id] img[src^="blob:"]')
    return next?.naturalWidth>0&&next.src!==src
  },original,{timeout:3500})
  const contents=await execute(h,`console.log(figma.getSlideGrid().flat()[0].findOne(n=>n.type==='TEXT').characters)`)
  console.log('Result',contents.slice(0,120))
  assert.ok(contents.includes(phrase+'Привет'))
  assert.deepEqual(errors,[])
 }finally{await finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
