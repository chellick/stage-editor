import fs from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)))
process.chdir(root)
const require=createRequire(path.join(root,'engine/package.json'))
const {zipSync,unzipSync}=require('fflate')
const release=path.join(root,'release')
await import('./stage-mcp.mjs')
await import('./tex-studio.mjs')
const publicExamples=path.join(root,'engine/public/plugin-examples')
const catalog=JSON.parse(await fs.readFile('engine/src/app/editor/slides/plugins/catalog.json','utf8'))
const plugins=path.join(release,'Plugins')
await fs.mkdir(path.join(plugins,'Figma samples'),{recursive:true})
async function copyPlugin(file,dest){
  const data=await fs.readFile(path.join(publicExamples,file+'.zip'))
  const pkg=unzipSync(data)
  const manifest=JSON.parse(Buffer.from(pkg['manifest.json']).toString('utf8'))
  if(!pkg[manifest.main]?.length)throw Error('Missing plugin main '+file)
  await fs.writeFile(path.join(plugins,dest+'.zip'),data)
}
for(const {id} of catalog)await copyPlugin(id,'Figma samples/'+id)
for(const [id,dest] of Object.entries({'chapter-map':'Chapter map',repeater:'Repeater',showcase:'Showcase','page-meter':'Page meter'}))await copyPlugin(id,dest)
await fs.copyFile('sample/plugins/PageMeter.ts',path.join(plugins,'PageMeter.ts'))
await fs.copyFile(path.join(publicExamples,'License.txt'),path.join(plugins,'Figma samples/License.txt'))
const kit={}
for(const name of ['build.mjs','manifest.json','package-lock.json','package.json','tsconfig.json','src/index.ts','src/stage.d.ts','dist/code.js','dist/plugin.zip']){
  kit['PluginKit/'+name]=await fs.readFile('sample/PluginKit/'+name)
}
const handbook=(await fs.readFile('PLUGINS.md','utf8'))
kit['PluginKit/PageMeter.ts']=await fs.readFile('sample/plugins/PageMeter.ts')
kit['PluginKit/README.md']=Buffer.from(handbook.replace('Plugins/PageMeter.ts','PageMeter.ts').replace('cd sample/PluginKit','cd PluginKit').replace('[sample/PluginKit](sample/PluginKit)','PluginKit').replace('[stage.d.ts](sample/PluginKit/src/stage.d.ts)','[stage.d.ts](src/stage.d.ts)').replace(/\[([a-z-]+\.(?:ts|js))\]\(engine\/.+?\)/g,'`$1`'))
await fs.writeFile(path.join(release,'PluginKit.zip'),zipSync(kit))
await fs.mkdir(path.join(release,'PluginAPI'),{recursive:true})
const apiSource='engine/src/app/editor/slides/plugins/'
for(const file of ['surface.ts','guest.js'])await fs.copyFile(apiSource+file,path.join(release,'PluginAPI',file))
await fs.copyFile('sample/PluginKit/src/stage.d.ts',path.join(release,'PluginAPI','stage.d.ts'))
await fs.writeFile(path.join(release,'PLUGINS.md'),handbook.replaceAll(']('+apiSource,'](PluginAPI/').replaceAll('](sample/PluginKit/src/','](PluginAPI/').replaceAll('](sample/PluginKit)','](PluginKit.zip)'))
await fs.copyFile('engine/public/Orbit.deck',path.join(release,'Orbit.deck'))
await fs.copyFile('sample/Editions.deck',path.join(release,'Editions.deck'))
await fs.copyFile('sample/Collections.deck',path.join(release,'Collections.deck'))
await fs.mkdir(path.join(release,'Design'),{recursive:true})
for(const file of ['Form.fig','Form.html','Switch.fig','Switch.html'])await fs.copyFile(path.join('sample/Design',file),path.join(release,'Design',file))
await fs.copyFile('engine/public/licenses/editions.txt',path.join(release,'Template-Credits.txt'))
await fs.copyFile('engine/LICENSE',path.join(release,'LICENSE-OpenPencil.txt'))
for(const name of ['STAGE-PRESENTING.md','STAGE-LARGE-DECKS.md','STAGE-VECTORS.md'])await fs.copyFile('engine/'+name,path.join(release,name))
const images=new Set(['evidence/long-500-shipped.json'])
for(const name of ['README.md','FEATURES.md','PARITY.md','TESTS.md','BUILD.md']){
  if(!await fs.stat(name).catch(()=>false))continue
  const body=(await fs.readFile(name,'utf8')).replaceAll('](release/','](')
    .replaceAll('](engine/STAGE-','](STAGE-').replaceAll('](engine/LICENSE)','](LICENSE-OpenPencil.txt)')
  for(const reference of body.matchAll(/\]\((evidence\/[a-zA-Z0-9._-]+\.png)\)/g))images.add(reference[1])
  await fs.writeFile(path.join(release,name),body)
}
await fs.mkdir(path.join(release,'evidence'),{recursive:true})
for(const image of images){
  if(await fs.stat(image).catch(()=>false))await fs.copyFile(image,path.join(release,image))
}
console.log('Stage distribution folder ready with',catalog.length+4,'plugins, Orbit.deck and the TypeScript starter.')
if(process.argv.includes('--source')){
  const entries=[]
  const ignore=new Set(['.git','.work','.wrangler','.cache','.agents','.codex','.aws','.DS_Store','.dev.vars','node_modules','__pycache__','.nuxt','.vite','scratch','target','.turbo','coverage','test-results','playwright-report','dist-e2e','dist-widget','dist-cloud','.worktrees','.idea','.build','dist-standalone','dist-ssr','videos','logs','npm-debug.log'])
  const walk=async name=>{
    const md=await fs.lstat(name)
    if(md.isSymbolicLink()){
      const link=await fs.readlink(name)
      const location=path.resolve(path.dirname(name),link)
      if(path.isAbsolute(link)||!location.startsWith(root+path.sep))throw Error('Invalid link in sources '+name)
      entries.push(name)
      return
    }
    if(!md.isDirectory()){entries.push(name);return}
    const items=await fs.readdir(name)
    for(const entry of items.sort()){
      if(ignore.has(entry)||/^(\.env($|\.)|\.npmrc$|\.bunfig\.local$)|\.(?:p12|pfx|key|pem|local|tsbuildinfo|log|pyc)$/.test(entry))continue
      if(entry==='dist'&&!['sample/PluginKit','engine/packages/canvaskit','engine/packages/taffy'].includes(name))continue
      if(name==='engine/tests/fixtures'&&['material3.fig','nuxtui.fig'].includes(entry))continue
      await walk(name+'/'+entry)
    }
  }
  for(const name of ['.gitignore','.tools/env','mac','sample','scripts','engine','package.json','package-lock.json','README.md','PLUGINS.md','FEATURES.md','PARITY.md','TESTS.md','BUILD.md']){
    if(await fs.lstat(name).catch(()=>false))await walk(name)
  }
  for(const image of images)if(await fs.stat(image).catch(()=>false))entries.push(image)
  // The standalone source has editable Orbit in engine/public. The four previews
  // are included so the README works immediately, even before a local build.
  for(const file of ['TeX.html','Orbit.deck','Orbit/Orbit.html','Orbit/Orbit.pptx','Orbit/Orbit.mp4','Orbit/Orbit.pdf']){
    if(await fs.stat('release/'+file).catch(()=>false))entries.push('release/'+file)
  }
  execFileSync('/usr/bin/tar',['--no-mac-metadata','-czf','release/Stage-source.tar.gz','--null','-T','-'],{input:entries.join('\0')+'\0',env:{...process.env,COPYFILE_DISABLE:'1'}})
  console.log(entries.length,'source files')
}
