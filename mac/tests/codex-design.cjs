'use strict'
// A local, generated design and no user content. --online sends a single
// synthetic request, with possible editor tool follow-ups, to the Codex CLI.
const {launch,root,tmp}=require('./harness.cjs')
const assert=require('node:assert/strict')
const path=require('node:path')
const {mkdtempSync}=require('node:fs')
const {execFileSync}=require('node:child_process')
const {setTimeout:pause}=require('node:timers/promises')
async function run(){
 const dir=mkdtempSync(path.join(tmp,'codex-design-'))
 const sample=path.join(dir,'Synthetic.fig')
 execFileSync('bun',['-e',`
 import {exportFigFile} from '@open-pencil/core/io/formats/fig'
 import {initCodec} from '@open-pencil/kiwi/fig/codec'
 import {SceneGraph} from '@open-pencil/scene-graph'
 import {colorToFill} from '@open-pencil/scene-graph/color'
 await initCodec()
 const graph=new SceneGraph(),page=graph.getPages()[0]
 graph.createNode('RECTANGLE',page.id,{name:'Mint',x:20,y:20,width:200,height:200,fills:[colorToFill('#37ae91')]})
 await Bun.write(process.argv[1],await exportFigFile(graph,{pageId:page.id,documentName:'Synthetic'}))
 `,sample],{cwd:path.join(root,'engine')})
 const h=await launch({packaged:process.argv.includes('--release'),name:'codex-design',locale:'en-US',args:[sample]})
 const {win,app,id,shot}=h
 try{
   win.setDefaultTimeout(7500)
   await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(1360,890);app.hide()})
   await id('properties-tab-ai').waitFor({timeout:30000})
   await id('properties-tab-ai').click()
   await id('chat-input').waitFor()
   await pause(450)
   await shot('codex-design')
   assert.equal(await win.locator('input[placeholder*="sk-"]:visible').count(),0)
   console.log('PASS design chat available')
   if(process.argv.includes('--online')){
     await id('chat-input').click()
     await win.keyboard.insertText('Check the current page with your editor tools. What is the only rectangle named? Reply with only its name. Do not edit the document.')
     await id('chat-send-button').click()
     const result=win.locator('[data-test-id="chat-message-assistant"]').last()
     await result.filter({hasText:/Mint/}).waitFor({timeout:135000})
     await pause(650)
     await shot('codex-design-response')
     console.log('PASS design assistant identified a synthetic layer')
   }
   assert.deepEqual(h.errors,[])
 }catch(error){
   await shot('codex-design-debug').catch(()=>{})
   console.log((await win.locator('body').innerText()).slice(-720))
   throw error
 }finally{await h.finish()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
