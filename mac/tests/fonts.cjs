const assert=require('node:assert/strict')
const path=require('node:path')
const {launch}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const fixture=path.join(__dirname,'fixtures','MarckScript-Regular.ttf')
const sample=`const names=['Marck Script','Manrope','JetBrains Mono','Playfair Display','Unbounded','Tinos','Balsamiq Sans','PT Mono']
const fonts=await figma.listAvailableFontsAsync()
const slide=stage.currentSlide
for(const [i,family] of names.entries()){
 if(!fonts.some(f=>f.fontName.family===family))throw Error('Missing family '+family)
 const font={family,style:'Regular'}
 await figma.loadFontAsync(font)
 const line=figma.createText()
 line.fontName=font
 line.fontSize=56
 line.characters='Привет, мир  /  '+family
 slide.appendChild(line)
 line.x=96;line.y=72+i*116
}
figma.closePlugin('Styles: '+fonts.length)`
async function test(){
 let profile
 for(const pass of [1,2,3]){
  const h=await launch({profile,name:'fonts-'+pass,packaged:process.argv.includes('--release')})
  const {win,id,menu,finish,errors,shot,network}=h
  profile=h.profile
  try{
   win.setDefaultTimeout(7500)
   await id('deck-tools').waitFor({timeout:20000})
   await menu('Fonts…')
   await id('font-settings-panel').waitFor()
   const row=win.locator('[data-font-file="MarckScript-Regular.ttf"]')
   if(pass===1){
    const files=win.waitForEvent('filechooser')
    await id('font-add').click()
    await (await files).setFiles(fixture)
    await row.waitFor()
    await id('fonts-browse').click()
    await id('font-library').waitFor()
    const library=await id('font-library').getAttribute('data-count')
    console.log('Offline Google Fonts',library)
    assert.ok(Number(library)>=2000)
    await id('fonts-cyrillic').check()
    const cyrillic=await id('font-library').getAttribute('data-count')
    console.log('Cyrillic',cyrillic)
    assert.ok(Number(cyrillic)>=300)
    await id('fonts-search').fill('Tinos')
    await win.locator('[data-family=Tinos]').waitFor()
    await id('font-favorite').click()
    await id('fonts-starred').click()
    assert.equal(await id('font-library').getAttribute('data-count'),'1')
    await id('fonts-starred').click()
    await id('fonts-search').fill('Manrope')
    await win.locator('[data-family=Manrope]').waitFor()
    await win.waitForTimeout(330)
    console.log('Manrope preview',await win.evaluate(()=>({style:document.querySelector('[data-family="Manrope"] span[dir]')?.getAttribute('style'),fonts:[...document.fonts].filter(f=>f.family.includes('Manrope')).map(f=>[f.family,f.status])})))
    await win.waitForFunction(()=>[...document.fonts].some(f=>f.status==='loaded'&&f.family.includes('Stage Preview Manrope')))
    await shot('fonts-collection')
   }
   if(pass!==3)assert((await row.innerText()).includes('Marck Script'))
   else assert.equal(await row.count(),0)
   if(pass===2){
    await win.keyboard.press('Escape')
    await id('font-settings-panel').waitFor({state:'hidden'})
    console.log(await execute(h,sample))
    await win.waitForTimeout(300)
    await shot('fonts-render')
    await menu('Fonts…')
    await row.waitFor()
    await id('font-forget').click()
    await row.waitFor({state:'hidden'})
   }
   console.log('Verified font library, pass',pass)
   assert.equal(errors.length,0)
   assert.equal(network.length,0)
  }catch(error){await shot('fonts-error').catch(()=>{});console.error((await win.locator('body').innerText()).slice(-900));throw error}
  finally{await finish()}
 }
}
test().catch(error=>{console.error(error);process.exitCode=1})
