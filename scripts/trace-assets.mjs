import fs from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const source=path.join(root,'node_modules/@visioncortex/vtracer/pkg')
const target=path.join(root,'engine/public/trace')
await fs.mkdir(target,{recursive:true})
const wasm='vtracer_wasm_bg.wasm'
await fs.copyFile(path.join(source,wasm),path.join(target,wasm))
// Keep the published wasm-bindgen adapter. Browser workers read the packaged
// asset from the app origin, without Node's filesystem or CommonJS exports.
const glue=await fs.readFile(path.join(source,'vtracer_wasm.js'),'utf8')
const head=glue.split('const wasmPath =')[0].replace(/^exports\.vectorize_.*$/gm,'')
if(head===glue||!head.includes('function vectorize_rgba')||head.includes('require('))throw Error('Unexpected VTracer package')
const worker=await fs.readFile(path.join(root,'scripts/trace-worker.js'),'utf8')
await fs.writeFile(path.join(target,'trace.worker.js'),'// Visioncortex VTracer 1.1.0, see licenses/vtracer.txt\n'+head+'\n'+worker)
