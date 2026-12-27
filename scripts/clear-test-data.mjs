// Discard only completed local test profiles and the generated roundtrip fixture.
// Never traverse the default userData folder or any file picked in the app.
import {readdir, stat, rm, lstat} from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
const dir=fileURLToPath(new URL('../.work/',import.meta.url))
const clean=process.argv.includes('--clean')
let n=0
for(const entry of await readdir(dir,{withFileTypes:true})){
 if(!entry.isDirectory())continue
 const folder=path.join(dir,entry.name)
 if(!/^(?:ui|video-test)-[A-Za-z\d]{6}$/u.test(entry.name))continue
 if((await lstat(folder)).mtimeMs>Date.now()-10*60*1000)continue
 const children=await readdir(folder)
 if(entry.name.startsWith('ui-')){
   if(children.includes('SingletonLock')||children.includes('SingletonSocket')||!children.includes('DevToolsActivePort'))continue
   if(!await stat(path.join(folder,'IndexedDB','stage_app_0.indexeddb.leveldb')).catch(()=>null))continue
 }else if(children.length!==1||children[0]!=='Roundtrip.deck')continue
 if(clean)await rm(folder,{recursive:true})
 n++
}
console.log(n,clean?'Stage test folders removed.':'disposable Stage test folders. Run with --clean to remove.')
