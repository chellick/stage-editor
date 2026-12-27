import {strFromU8,unzipSync} from 'fflate'
export function parsePages(value:string,max:number):number[]{
  const pages=new Set<number>()
  for(const part of value.split(',')){
    const match=/^\s*(\d+)(?:\s*[-–—]\s*(\d+))?\s*$/u.exec(part)
    if(!match)return []
    const first=Number(match[1]),last=match[2]?Number(match[2]):first
    if(!(first>=1&&first<=last&&last<=max)||last-first>119)return []
    for(let i=first;i<=last;i++)pages.add(i)
    if(pages.size>120)return []
  }
  return [...pages]
}
async function office(file:File){
  let bytes=0
  const data=unzipSync(new Uint8Array(await file.arrayBuffer()),{
    filter:entry=>{
      if(!/^(?:word\/document\.xml|ppt\/slides\/slide\d+\.xml)$/u.test(entry.name))return false
      bytes+=entry.originalSize
      if(bytes>12_000_000)throw RangeError('File')
      return true
    }
  })
  const paths=Object.keys(data).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}))
  return paths.map(path=>{
    const xml=strFromU8(data[path])
    if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('XML')
    const doc=new DOMParser().parseFromString(xml,'application/xml')
    if(doc.querySelector('parsererror'))throw Error('XML')
    return Array.from(doc.getElementsByTagNameNS('*','p'),p=>
      Array.from(p.getElementsByTagNameNS('*','t'),t=>t.textContent).join('').trim()
    ).filter(Boolean).join('\n')
  }).join('\n\n')
}
export async function readSource(file:File){
  if(!file.size||file.size>32*1024*1024)throw RangeError('File')
  const name=file.name.toLowerCase()
  const text=name.endsWith('.pdf')?await (await import('./pdf')).extractPDF(file):
    /\.(docx|pptx)$/.test(name)?await office(file):await file.text()
  if(!text.trim()||text.length>500000||text.includes('\0'))throw Error('File')
  return text.replace(/^\uFEFF/,'').trim()
}
