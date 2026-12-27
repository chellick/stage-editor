'use strict'
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const path=require('node:path')
const {setTimeout:delay}=require('node:timers/promises')
const {evidence}=require('./harness.cjs')
async function eventually(fn,label,timeout=9000){
  const limit=Date.now()+timeout
  do{
    if(await fn())return
    await delay(65)
  }while(Date.now()<limit)
  throw Error('Timed out waiting for '+label)
}
async function guests(url) {
  assert.equal(new URL(url).hostname,'127.0.0.1')
  const browser=await chromium.launch({
    executablePath:process.env.STAGE_TEST_BROWSER,
    headless:true,args:['--disable-background-networking']
  })
  const errors=[],network=[],posted=[]
  async function guest(locale='en-US',width=393,height=852,scheme='light') {
    const page=await browser.newPage({locale,viewport:{width,height},deviceScaleFactor:1,colorScheme:scheme,
      hasTouch:true,isMobile:true})
    page.setDefaultTimeout(5800)
    page.on('pageerror',error=>errors.push(String(error)))
    await page.route('**/*',route=>{
      const req=route.request()
      if(!req.url().startsWith(url)){
        network.push(new URL(req.url()).origin)
        return route.abort()
      }
      if(req.method()==='POST')posted.push(req.postDataJSON().action)
      return route.continue()
    })
    await page.goto(url,{waitUntil:'domcontentloaded'})
    await page.locator('#status[data-mode=live]').waitFor()
    await eventually(()=>page.locator('#slide').evaluate(node=>node.naturalWidth>220),'audience image')
    assert.doesNotMatch(await page.locator('body').innerText(),/PRIVATE|DO_NOT_SEND/)
    await hidden(page,'#spotlight')
    return page
  }
  return {guest,errors,network,posted,close:()=>browser.close()}
}
const hidden=(page,selector)=>page.locator(selector).waitFor({state:'hidden'})
const status=(page,key)=>page.locator('#status[data-mode="'+key+'"]').waitFor()
const photo=(page,name)=>page.screenshot({path:path.join(evidence,'stage-spotlight-'+name+'.png'),animations:'disabled',scale:'css'})
const ready=(page,n)=>eventually(async()=>await page.locator('#step').innerText()==='Шаг '+n+' / 2','build '+n)
const slide=(page,n)=>eventually(async()=>await page.locator('#counter').innerText()==='Slide '+n+' / 3','slide '+n)
async function fits(page) {
 const result=await page.evaluate(()=>{
   const root=document.documentElement
   const bounds=id=>document.getElementById(id).getBoundingClientRect()
   return {
     overflow:root.scrollWidth-root.clientWidth,
     release:bounds('release').width, next:bounds('next').width,
     height:bounds('remote').height, nextHeight:bounds('next').height
   }
 })
 assert(result.overflow<=1,'horizontal overflow '+JSON.stringify(result))
 assert(result.release>=78&&result.next>=95&&result.height>=90&&result.nextHeight>=44,
   'touch controls '+JSON.stringify(result))
}
module.exports={guests,eventually,hidden,status,photo,ready,slide,fits}
