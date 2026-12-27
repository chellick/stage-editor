import fs from 'node:fs/promises'
import path from 'node:path'
const root=path.resolve('engine/packages/vue/src/i18n')
const languages=['en','ru','de','fr','es','it','pl','pt-br','ja','ko','zh-cn','ar']
const text=p=>fs.readFile(p,'utf-8')
const write=(p,s)=>fs.writeFile(p,s)
const names=await fs.readdir('scripts/strings')
for(const file of names.filter(n=>n.endsWith('.tsv'))){
  const rows=(await text('scripts/strings/'+file)).trim().split('\n').filter(l=>l.trim() && !l.startsWith('#')).map(l=>l.split('|'))
  const name=path.basename(file,'.tsv')
  const obj=lang=>Object.fromEntries(rows.map(([key,...values])=>[key,values[languages.indexOf(lang)]||values[0]]))
  if(Object.keys(obj('en')).length!==rows.length)throw Error('Repeated key in '+name)
  const nameVar=name+'MessageDefaults'
  const main=path.join(root,'messages.ts')
  const defaults=path.join(root,'messages',name+'.ts')
  await write(defaults,'export const '+nameVar+' = '+JSON.stringify(obj('en'),null,2)+'\n')
  let index=await text(main)
  if(!index.includes('import { '+nameVar+' }')) {
    index=index.replace("import { slideMessageDefaults }","import { "+nameVar+" } from '#vue/i18n/messages/"+name+"'\nimport { slideMessageDefaults }").replace('  slides: slideMessageDefaults,','  '+name+': '+nameVar+',\n  slides: slideMessageDefaults,')
    await write(main,index)
  }
  for(const lang of languages.slice(1)){
    const dir=path.join(root,'locales',lang)
    const p=path.join(dir,'index.ts')
    await write(path.join(dir,name+'.json'),JSON.stringify(obj(lang),null,2)+'\n')
    let index=await text(p)
    if(!index.includes('import '+name+' from')){
      index=index.replace('import slides from', "import "+name+" from './"+name+".json'\nimport slides from").replace('  slides,','  '+name+',\n  slides,')
      await write(p,index)
    }
  }
}
