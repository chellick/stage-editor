'use strict'
// The offline catalog is shipped in source so normal rebuilds need no access to GitHub.
const fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'..')
const output=path.join(root,'engine/public/plugin-examples')
const app=path.join(root,'engine/src/app/editor/slides/plugins')
const examples=path.join(root,'.work/examples')
const tested=JSON.parse(fs.readFileSync(path.join(root,'.work/official-results.json'),'utf8'))
if(tested.length!==20||tested.some(x=>x.pass!==true||!/^[-a-z]+$/.test(x.name)))throw Error('Run mac/tests/official.cjs first')
fs.mkdirSync(output,{recursive:true})
const list=tested.map(({name:id})=>{
  const {name}=JSON.parse(fs.readFileSync(path.join(examples,id,'manifest.json'),'utf8'))
  fs.copyFileSync(path.join(examples,id+'.zip'),path.join(output,id+'.zip'))
  return {id,name}
}).sort((a,b)=>a.name.localeCompare(b.name,'en'))
for(const [id,file] of Object.entries({'chapter-map':'sample/PluginKit/dist/plugin.zip',showcase:'sample/plugins/Showcase.zip',repeater:'sample/plugins/Repeater.zip'})){
  fs.copyFileSync(path.join(root,file),path.join(output,id+'.zip'))
}
const ts=require('../engine/node_modules/typescript')
const {zipSync}=require('../engine/node_modules/fflate')
const meter=fs.readFileSync(path.join(root,'sample/plugins/PageMeter.ts'),'utf8')
const compiled=ts.transpileModule(meter,{fileName:'code.ts',reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020,newLine:ts.NewLineKind.LineFeed}})
if(compiled.diagnostics?.length)throw Error('Invalid sample plugin')
fs.writeFileSync(path.join(output,'page-meter.zip'),zipSync({
 'manifest.json':Buffer.from(JSON.stringify({name:'Page meter',api:'1.0.0',editorType:['slides'],main:'code.js',stageSource:'code.ts',networkAccess:{allowedDomains:['none']}},null,2)),
 'code.ts':Buffer.from(meter),
 'code.js':Buffer.from(compiled.outputText)
}))
const license=fs.readFileSync(path.join(examples,'LICENSE.md'),'utf8')
fs.writeFileSync(path.join(output,'License.txt'),'Figma plugin samples\nhttps://github.com/figma/plugin-samples/tree/03131bef561eb25ee2b704e3b39e40acc70330e0\n\n'+license)
fs.writeFileSync(path.join(app,'catalog.json'),JSON.stringify(list,null,2)+'\n')
console.log('Prepared',list.length+4,'offline samples')
