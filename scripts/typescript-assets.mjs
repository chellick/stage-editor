import fs from 'node:fs/promises'
import path from 'node:path'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const plugin=path.join(root,'engine/public/plugin-compiler')
const require=createRequire(path.join(root,'engine/package.json'))
const wrapper=require.resolve('typescript')
const typescript=(await fs.stat(wrapper)).size>500000?wrapper:createRequire(wrapper).resolve('@typescript/old')
const dir=path.dirname(path.dirname(typescript))
const pkg=JSON.parse(await fs.readFile(path.join(dir,'package.json'),'utf8'))
if(pkg.name!=='typescript'||!pkg.version.startsWith('6.'))throw Error('Expected the TS 6 browser compiler')
await fs.mkdir(plugin,{recursive:true})
await fs.copyFile(typescript,path.join(plugin,'typescript.js'))
await fs.copyFile(path.join(dir,'LICENSE.txt'),path.join(plugin,'LICENSE.txt'))
await fs.copyFile(path.join(root,'scripts/plugin-compiler.js'),path.join(plugin,'worker.js'))
for(const name of ['ThirdPartyNoticeText.txt','CopyrightNotice.txt']){
 if(await fs.stat(path.join(dir,name)).catch(()=>null))await fs.copyFile(path.join(dir,name),path.join(plugin,name))
}
console.log('Prepared plugin compiler',pkg.version)
