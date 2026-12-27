import fs from 'node:fs/promises'
import path from 'node:path'
const out='engine/public/pdf'
await fs.mkdir(out,{recursive:true})
const root='node_modules/pdfjs-dist'
for(const item of ['LICENSE','standard_fonts','cmaps','wasm']){
 await fs.cp(path.join(root,item),path.join(out,item),{
  recursive:true,
  filter:file=>!path.basename(file).startsWith('quickjs-eval')
 })
}
