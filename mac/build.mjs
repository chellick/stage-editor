import {packager} from '@electron/packager'
import {createRequire} from 'node:module'
import path from 'node:path'
import fs from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const require = createRequire(import.meta.url)
const mac = path.dirname(fileURLToPath(import.meta.url))
const root = path.dirname(mac)
const build = path.join(root,'.work')
const output = process.env.STAGE_BUILD_PROBE==='1'?path.join(build,'launch-probe'):path.join(root,'release')
const temp = await fs.mkdtemp(path.join(build,'bundle-'))
const appDir = path.join(temp,'src')
const pkg = require('./package.json')
const electronVersion = pkg.devDependencies.electron
const cache = path.join(build,'electron-cache')
const sharp = require(path.join(root,'engine/tools/generate/brand/node_modules/sharp'))

// Node's copyFile can silently fall back to a full copy on macOS. Use the
// system clonefile path for the multi-GB assets of each independent app build.
function copyResource(source,destination) {
  execFileSync('/bin/cp',['-c',source,destination])
}

async function icon() {
 const svg = path.join(mac,'assets/Stage.svg')
 const target = path.join(temp,'Stage.icns')
 // Modern macOS uses the PNG representations in the ICNS container.
 const chunk = (id, bytes) => {
   const header=Buffer.alloc(8)
   header.write(id,0,4,'ascii')
   header.writeUInt32BE(bytes.length+8,4)
   return Buffer.concat([header,bytes])
 }
 const sizes = {icp4:16,ic11:32,icp5:32,ic12:64,ic07:128,ic13:256,ic08:256,ic14:512,ic09:512,ic10:1024}
 const reps = await Promise.all(Object.entries(sizes).map(async ([id,size]) =>
   chunk(id,await sharp(svg).resize(size).png().toBuffer())))
 await fs.writeFile(target,chunk('icns',Buffer.concat(reps)))
 return target
}
async function electronZip() {
 const name='electron-v'+electronVersion+'-darwin-arm64.zip'
 const zip = (await fs.readdir(cache,{recursive:true}).catch(()=>[])).find(p=>path.basename(p)===name)
 return zip?path.dirname(path.join(cache,zip)):undefined
}
await fs.mkdir(output,{recursive:true})
await fs.mkdir(appDir)
for(const file of ['main.cjs','codex.cjs','dock.cjs','mcp.cjs','gpt.cjs','assistant.cjs','vision.cjs','spelling.cjs','font-library.cjs','files.cjs','preload.cjs','menus.cjs','locale.cjs','panel.cjs']){
 await fs.copyFile(path.join(mac,file),path.join(appDir,file))
}
await fs.cp(path.join(mac,'editing'),path.join(appDir,'editing'),{recursive:true})
await fs.mkdir(path.join(appDir,'mcp'))
await fs.copyFile(path.join(mac,'mcp/tools.cjs'),path.join(appDir,'mcp/tools.cjs'))
await fs.cp(path.join(mac,'audience'),path.join(appDir,'audience'),{recursive:true})
await fs.copyFile(path.join(root,'engine/LICENSE'),path.join(appDir,'LICENSE-OpenPencil'))
await fs.writeFile(path.join(appDir,'package.json'),JSON.stringify({
  name:pkg.name, productName:'Stage', version:pkg.version, description:pkg.description,
  author:pkg.author,main:pkg.main, private:true
}))
await fs.cp(path.join(root,'engine/dist'),path.join(appDir,'site'),{recursive:true})
await fs.access(path.join(appDir,'site/index.html'))
const [folder] = await packager({
  dir:appDir, out:temp, platform:'darwin', arch:'arm64',name:'Stage',appVersion:pkg.version,
  appCategoryType:'public.app-category.productivity', appBundleId:'local.stage.slides',
  electronVersion, download:{cacheRoot:cache}, electronZipDir:await electronZip(), darwinDarkModeSupport:true,
  asar:true, prune:false, icon:await icon(), osxSign:false,
  extendInfo:{
    CFBundleDisplayName:'Stage',
    NSHighResolutionCapable:true,
    NSHumanReadableCopyright:'Stage. Contains OpenPencil, copyright 2026 Danila Poyarkov and OpenPencil contributors (MIT).',
    CFBundleDocumentTypes:[
      { CFBundleTypeName:'Slides document', CFBundleTypeExtensions:['deck'], CFBundleTypeRole:'Editor', LSHandlerRank:'Alternate' },
      { CFBundleTypeName:'PowerPoint presentation', CFBundleTypeExtensions:['pptx'], CFBundleTypeRole:'Editor', LSHandlerRank:'Alternate' },
      { CFBundleTypeName:'Design file', CFBundleTypeExtensions:['fig','jam'], CFBundleTypeRole:'Editor', LSHandlerRank:'Alternate' }
    ],
  }
})
const candidate=path.join(folder,'Stage.app')
const spelling=path.join(candidate,'Contents/Helpers/StageSpelling')
await fs.mkdir(path.dirname(spelling),{recursive:true})
const spellBinary=path.join(build,'spelling/StageSpelling')
const spell=await fs.stat(spellBinary).catch(()=>null)
if(!spell||spell.mtimeMs<(await fs.stat(path.join(mac,'Spelling.swift'))).mtimeMs)execFileSync('/bin/zsh',[path.join(root,'scripts/spelling.sh')],{cwd:root,stdio:'inherit'})
await fs.copyFile(spellBinary,spelling)
execFileSync('/usr/bin/codesign',['--force','--sign','-',spelling],{stdio:'inherit'})
const vision=path.join(candidate,'Contents/Helpers/StageVision')
await fs.mkdir(path.dirname(vision),{recursive:true})
const visionSource=path.join(mac,'Vision.swift')
const visionBinary=path.join(build,'vision/StageVision')
const binary=await fs.stat(visionBinary).catch(()=>null)
if(!binary||binary.mtimeMs<(await fs.stat(visionSource)).mtimeMs)execFileSync('/bin/zsh',[path.join(root,'scripts/vision.sh')],{cwd:root,stdio:'inherit'})
await fs.copyFile(visionBinary,vision)
execFileSync('/usr/bin/codesign',['--force','--sign','-',vision],{stdio:'inherit'})
if(process.env.STAGE_BASE_FONTS!=='1'){
 const destination=path.join(candidate,'Contents/Resources/Fonts')
 await fs.mkdir(destination,{recursive:true})
 for(const name of ['type.bin','index.json','catalog.json','Font licenses.txt']){
   copyResource(path.join(build,'gf/packed',name),path.join(destination,name))
 }
}
if(process.env.STAGE_NO_MODEL==='0'){
 const resources=path.join(candidate,'Contents/Resources')
 const model='Qwen3.5-4B-Q4_K_M.gguf'
 const helper=path.join(candidate,'Contents/Helpers/StageAssistant')
 await fs.mkdir(path.dirname(helper),{recursive:true})
 await fs.mkdir(path.join(resources,'Models'),{recursive:true})
 await fs.copyFile(path.join(build,'llm/build/StageAssistant'),helper)
 copyResource(path.join(build,'llm',model),path.join(resources,'Models',model))
 for(const name of ['LICENSE-llama.cpp.txt','LICENSE-Qwen.txt','NOTICE.txt'])await fs.copyFile(path.join(mac,'assistant',name),path.join(resources,'Models',name))
 execFileSync('/usr/bin/codesign',['--force','--sign','-',helper],{stdio:'inherit'})
}
execFileSync('/usr/bin/codesign',['--force','--deep','--sign','-',candidate],{stdio:'inherit'})
execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',candidate],{stdio:'inherit'})
const finalPath=path.join(output,'Stage.app')
const previous=path.join(temp,'Stage-previous.app')
let moved=false
try { await fs.rename(finalPath,previous);moved=true } catch(e) { if(e.code!=='ENOENT')throw e }
try { await fs.rename(candidate,finalPath) }
catch(e) { if(moved)await fs.rename(previous,finalPath);throw e }
await fs.rm(temp,{recursive:true,force:true})
console.log('Packaged',finalPath)
