import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import fs from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const require=createRequire(path.join(root,'engine/package.json'))
const {build}=require('esbuild')
const work=path.join(root,'engine/public/tex')
await fs.mkdir(work,{recursive:true})
const opts={cwd:root,encoding:'utf8',maxBuffer:4e6}
let glyphs
try{glyphs=execFileSync('python3',['scripts/tex-glyphs.py'],opts)}
catch{glyphs=execFileSync('uv',['run','--isolated','--with','fonttools==4.60.1','python','scripts/tex-glyphs.py'],opts)}
if(!JSON.parse(glyphs)[1072])throw Error('Missing Cyrillic characters')
await build({entryPoints:[path.join(root,'scripts/tex-worker.js')],outfile:path.join(work,'worker.js'),
 bundle:true,minify:true,platform:'browser',format:'iife',target:'es2022',legalComments:'inline',
 define:{INTER_GLYPHS:glyphs.trim()},banner:{js:'// MathJax 3.2.2 (Apache-2.0) + Inter outlines (OFL), see licenses/mathjax.txt'}})
const license=await fs.readFile(path.join(root,'node_modules/mathjax-full/LICENSE'),'utf8')
const font=await fs.readFile(path.join(root,'engine/packages/core/assets/Inter-OFL.txt'),'utf8')
await fs.writeFile(path.join(root,'engine/public/licenses/mathjax.txt'),
 'MathJax 3.2.2 · https://github.com/mathjax/MathJax-src\nCopyright MathJax, Inc. and the MathJax Consortium\n'+license+
 '\n\nCyrillic outline supplement derived from InterVariable.ttf\n'+font)
console.log('Stage TeX worker', (await fs.stat(path.join(work,'worker.js'))).size,'bytes')
