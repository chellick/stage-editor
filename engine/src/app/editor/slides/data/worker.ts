import {parseCells,spreadsheetRows,type DataSheet} from '@open-pencil/core/io/tabular'

function decode(bytes:Uint8Array){
  if(bytes[0]===255&&bytes[1]===254)return new TextDecoder('utf-16le').decode(bytes)
  if(bytes[0]===254&&bytes[1]===255)return new TextDecoder('utf-16be').decode(bytes)
  try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
  catch{return new TextDecoder('windows-1251').decode(bytes)}
}

self.onmessage=(event:MessageEvent<{bytes:ArrayBuffer;name:string}>)=>{
  try{
    const bytes=new Uint8Array(event.data.bytes)
    const name=event.data.name
    const result:DataSheet[]=/\.xlsx$/i.test(name)
      ?spreadsheetRows(bytes)
      :[{name,rows:parseCells(decode(bytes),/\.tsv$/i.test(name)?'\t':undefined)}]
    self.postMessage(result)
  }catch{self.postMessage(null)}
}
