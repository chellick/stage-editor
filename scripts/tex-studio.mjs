import fs from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import { insertions,examples,symbols } from '../engine/src/app/editor/slides/graphics/tex-library.ts'

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const read=name=>fs.readFile(path.join(root,name),'utf8')
const labels=JSON.parse(await read('engine/packages/vue/src/i18n/locales/ru/graphics.json'))
const worker=await read('engine/public/tex/worker.js')
const licenses=await read('engine/public/licenses/mathjax.txt')
const embedded=value=>JSON.stringify(value).replaceAll('<','\\u003c')
const html=(await read('scripts/tex-studio.html'))
  .replace('/*STAGE_LIBRARY*/',()=>embedded({examples,insertions,symbols,labels}))
  .replace('/*STAGE_WORKER*/',()=>embedded(worker))
  .replace('</body>',()=>'<script type="text/plain" id="licenses">'+licenses.replaceAll('<','&lt;')+'</script>\n</body>')
await fs.mkdir(path.join(root,'release'),{recursive:true})
await fs.writeFile(path.join(root,'release/TeX.html'),html)
