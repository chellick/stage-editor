import fs from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const out=path.join(root,'release')
const sdk=path.join(root,'engine/packages/mcp/node_modules/@modelcontextprotocol/server')
const depRoot=path.dirname(path.dirname(await fs.realpath(sdk)))
const licenses=[]
for(const name of ['@modelcontextprotocol/server','@modelcontextprotocol/core','zod']){
  const dir=path.join(depRoot,name)
  const pkg=JSON.parse(await fs.readFile(path.join(dir,'package.json'),'utf8'))
  licenses.push(name+' '+pkg.version+'\n\n'+await fs.readFile(path.join(dir,'LICENSE'),'utf8'))
}
const bun=await fs.access(path.join(root,'.tools/bin/bun')).then(()=>path.join(root,'.tools/bin/bun'),()=>'bun')
await fs.mkdir(out,{recursive:true})
const file=path.join(out,'Stage-MCP.cjs')
execFileSync(bun,['build','mac/mcp/server.cjs','--target=node','--format=cjs','--outfile='+file+'.tmp'],{cwd:root,stdio:'inherit'})
await fs.rename(file+'.tmp',file)
await fs.writeFile(path.join(out,'Stage-MCP-LICENSES.txt'),licenses.join('\n\n'))

