// Compile upstream TS as ES2020 with no changes to plugin source and no build/install scripts.
const fs=require('node:fs'),path=require('node:path')
const ts=require('../engine/node_modules/typescript/lib/typescript.js')
const {zipSync}=require('../engine/node_modules/fflate')
const dest=path.resolve(__dirname,'../.work/examples')
const examples=[
 'barchart','piechart','vector-path','create-rects-shapes','post-message','invert-image',
 'stats','circletext','sierpinski','text-search','styles-to-variables','document-change',
 'resizer','svg-inserter','png-crop','go-to','variables-import-export','icon-drag-and-drop',
 'text-review','create-shapes-connectors'
]
for(const id of examples){
 const dir=path.join(dest,id)
 const read=file=>fs.readFileSync(path.join(dir,file))
 const bytes=read('manifest.json'), manifest=JSON.parse(bytes)
 const js=fs.existsSync(path.join(dir,'code.ts'))?Buffer.from(ts.transpileModule(read('code.ts').toString(),{
    compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.None}
 }).outputText):read('code.js')
 const plugin={'manifest.json':bytes,'LICENSE.md':fs.readFileSync(path.join(dest,'LICENSE.md')),[manifest.main]:js}
 const ui=manifest.ui
 for(const file of typeof ui==='string'?[ui]:Object.values(ui??{}))plugin[file]=read(file)
 fs.writeFileSync(path.join(dest,id+'.zip'),zipSync(plugin))
}
console.log('Compiled',examples.length,'upstream samples for interoperability tests')
