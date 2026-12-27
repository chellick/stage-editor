import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {readFileSync,mkdirSync,writeFileSync,existsSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {execFileSync} from 'node:child_process'
const root=dirname(fileURLToPath(import.meta.url))
const workspace=resolve(root,'../../engine')
const installed=existsSync(resolve(root,'node_modules/typescript/bin/tsc'))
const modules=installed?root:workspace
const get=createRequire(resolve(modules,'package.json'))
const {build}=get('esbuild')
const {zipSync,strToU8}=get('fflate')
const manifest=JSON.parse(readFileSync(resolve(root,'manifest.json'),'utf8'))
const args=['--project',resolve(root,'tsconfig.json')]
if(!installed)args.push('--typeRoots',resolve(modules,'node_modules'))
execFileSync(process.execPath,[get.resolve(installed?'typescript/bin/tsc':'typescript/bin/tsc6'),...args],{stdio:'inherit'})
const dir=resolve(root,'dist')
mkdirSync(dir,{recursive:true})
const bundle=await build({entryPoints:[resolve(root,'src/index.ts')],bundle:true,format:'iife',target:'es2022',platform:'neutral',write:false,legalComments:'inline'})
const js=bundle.outputFiles[0].contents
writeFileSync(resolve(dir,'code.js'),js)
const files={'manifest.json':strToU8(JSON.stringify({...manifest,main:'code.js'},null,2)),'code.js':js}
const filename=resolve(dir,'plugin.zip')
writeFileSync(filename,zipSync(files))
console.log('Packaged',filename)
