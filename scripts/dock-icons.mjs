import {createRequire} from 'node:module'
import fs from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const sharp=createRequire(path.join(root,'engine/tools/generate/brand/package.json'))('sharp')
const svg=await fs.readFile(path.join(root,'mac/assets/Stage.svg'),'utf8')
const dir=path.join(root,'engine/public/stage-icons')
await fs.mkdir(dir,{recursive:true})
const palettes={
  orange:['ff9952','f76322','e93b12','ffb88c','ffb386','ffdbbf','fff5ec','fa5b20','ac2607','57301b'],
  blue:['63c3ff','1678fd','0645dc','91deff','83c6ff','bfdeff','ecf6ff','1678fd','0043aa','112757'],
  violet:['bb93ff','8245f9','5424db','dab5ff','b796ff','d4c2ff','f9f4ff','8245f9','4616ae','382357'],
  green:['58e8c1','0bb189','007462','8bf5d4','6ae4c1','b1f5dd','edfff7','0ca983','005f4a','185145'],
  pink:['ff91c5','ef327c','c6145f','ffb6d4','ff9bc8','ffc6e0','fff2fa','ef327c','a70b51','581538'],
  graphite:['676c77','2b2c33','141518','828695','9699a4','c8cbd3','f1f3f6','303036','0b0c11','16161b']
}
for(const [name,colors] of Object.entries(palettes)){
  const source=svg.replace(/#([a-f0-9]{6})/gi,(hex,id)=>'#'+(colors[palettes.orange.indexOf(id)]??id))
  await sharp(Buffer.from(source)).png().toFile(path.join(dir,name+'.png'))
}
