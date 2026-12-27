import {unzipSync} from 'fflate'
import {all,attr,child,children,num,reference,xml,type Element} from './formats/pptx/opc'

export const SHEET_LIMITS={fileBytes:16*1024*1024,columns:128,rows:10001,cells:120000,field:32768} as const
export type DataSheet={name:string;rows:string[][];x?:number;y?:number}
function limit():never{throw Error('Table is too large')}
function checkGrid(height:number,width:number){
  if(height>SHEET_LIMITS.rows||width>SHEET_LIMITS.columns||height*width>SHEET_LIMITS.cells)limit()
}
function trimmed(input:string[][]){
  const start=input.findIndex(row=>row.some(Boolean))
  if(start<0)return {rows:[],x:0,y:0}
  let end=input.length-1
  while(!input[end]?.some(Boolean)&&end>start)end--
  const rows=input.slice(start,end+1)
  let left:number=SHEET_LIMITS.columns,right=-1
  for(const row of rows)for(const [col,name] of row.entries())if(name){
    left=Math.min(left,col)
    right=Math.max(right,col)
  }
  checkGrid(rows.length,right-left+1)
  return {x:left,y:start,rows:rows.map(row=>Array.from({length:right-left+1},(_,x)=>row?.[left+x]??''))}
}
function delimiter(text:string){
  const first=text.split(/\r?\n/,1)[0]
  if(/^sep=[,;\t|]$/i.test(first))return first.at(-1)??','
  const counts=new Map([['\t',0],[';',0],[',',0],['|',0]])
  let quote=false
  for(const char of first){
    if(char==='"')quote=!quote
    if(!quote&&counts.has(char))counts.set(char,(counts.get(char)??0)+1)
  }
  if(counts.get('\t'))return '\t'
  if(counts.get(';')&&first.includes(',')){
    const semis=counts.get(';')??0
    if(semis>1||/\d,\d/.test(first))return ';'
  }
  return [...counts].sort((a,b)=>b[1]-a[1])[0][0]
}

/** Parser shared by the table editor's file import, TSV clipboard, and text view. */
export function parseCells(value:string,separator?:string):string[][]{
  if(value.length>SHEET_LIMITS.fileBytes)limit()
  let text=value.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')
  const sep=separator??delimiter(text)
  if(/^sep=[,;\t|]\n/i.test(text))text=text.slice(6)
  const rows:string[][]=[]
  let row:string[]=[],field='',quoted=false,columns=0
  function commit(){
    if(field.length>SHEET_LIMITS.field)limit()
    row.push(field)
    field=''
    columns=Math.max(columns,row.length)
    checkGrid(rows.length+1,columns)
  }
  for(let i=0;i<text.length;i++){
    const c=text[i]
    if(quoted){
      if(c==='"'&&text[i+1]==='"'){field+='"';i++}
      else if(c==='"')quoted=false
      else field+=c
    }else if(c==='"'&&!field)quoted=true
    else if(c===sep)commit()
    else if(c==='\n'){commit();rows.push(row);row=[]}
    else field+=c
  }
  if(quoted)throw Error('Unclosed quote')
  if(field||row.length||!rows.length){commit();rows.push(row)}
  return rows.map(values=>Array.from({length:columns},(_,c)=>values[c]??''))
}
export function cellsToText(rows:readonly string[][],separator='\t'){
  const quote=(s:string)=>s.includes(separator)||/["\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s
  return rows.map(row=>row.map(quote).join(separator)).join('\n')
}

function position(name:string){
  const letters=name.match(/^[A-Z]+/i)?.[0]
  if(!letters)return null
  let index=0
  for(const c of letters.toUpperCase()){
    index=index*26+c.charCodeAt(0)-64
    if(index>SHEET_LIMITS.columns)limit()
  }
  return index-1
}
function drawingText(node:Element|undefined){return all(node,'t').map(t=>t.textContent??'').join('')}
function serialDate(value:number,from1904:boolean){
  if(!Number.isFinite(value)||value<0||value>2958465)return null
  const days=(from1904?Date.UTC(1904,0,1):Date.UTC(1899,11,value<60?31:30))
  const iso=new Date(days+Math.round(value*86400000)).toISOString()
  return iso.slice(0,10)+(value%1?' '+iso.slice(11,19):'')
}
function worksheet(data:Uint8Array,strings:string[],formats:number[],from1904:boolean){
  const out:string[][]=[]
  let maxWidth=0
  const source=child(xml(data),'sheetData')
  for(const row of children(source,'row')){
    const y=num(row,'r',out.length+1)-1
    if(!Number.isInteger(y)||y<0)continue
    const values:string[]=[]
    for(const cell of children(row,'c')){
      const raw=child(cell,'v')?.textContent??''
      const type=attr(cell,'t')
      const format=formats[num(cell,'s',0)]
      let value=raw
      if(type==='s')value=strings[Number(raw)]??''
      if(type==='inlineStr')value=drawingText(child(cell,'is'))
      if(type==='b')value=raw==='1'?'TRUE':'FALSE'
      if((!type||type==='n')&&raw){
        if(format>=14&&format<=22)value=serialDate(Number(raw),from1904)??raw
        if(format===9||format===10)value=String(Number((Number(raw)*100).toPrecision(12)))+'%'
      }
      if(!value)continue
      if(value.length>SHEET_LIMITS.field)limit()
      const x=position(attr(cell,'r'))??values.length
      maxWidth=Math.max(maxWidth,x+1)
      checkGrid(y+1,maxWidth)
      values[x]=value
    }
    if(values.length){
      while(out.length<y)out.push([])
      out[y]=values
    }
  }
  return trimmed(out)
}

/** XLSX data only, read from local package parts. No links, macros or formula evaluation. */
export function spreadsheetRows(data:Uint8Array):DataSheet[]{
  if(data.byteLength>SHEET_LIMITS.fileBytes)limit()
  let size=0,count=0
  const files=unzipSync(data,{filter(entry){
    if(++count>4096)limit()
    if(!/^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[a-z\d_-]+\.xml)$/i.test(entry.name))return false
    size+=entry.originalSize
    if(size>24*1024*1024||entry.originalSize>12*1024*1024)limit()
    return true
  }})
  if(!files['xl/workbook.xml'])throw Error('Missing workbook')
  const workbook=xml(files['xl/workbook.xml'])
  const from1904=['1','true'].includes(attr(child(workbook,'workbookPr'),'date1904'))
  const rels=new Map<string,string>()
  if(files['xl/_rels/workbook.xml.rels']){
    for(const rel of children(xml(files['xl/_rels/workbook.xml.rels']),'Relationship')){
      if(attr(rel,'TargetMode')==='External')continue
      const path=attr(rel,'Target').replace(/^\/?xl\//,'')
      if(/^worksheets\/[a-z\d_-]+\.xml$/i.test(path))rels.set(attr(rel,'Id'),'xl/'+path)
    }
  }
  const translations=files['xl/sharedStrings.xml']
  const strings=translations?children(xml(translations),'si').map(drawingText):[]
  const styleFile=files['xl/styles.xml']
  const formats=styleFile?children(child(xml(styleFile),'cellXfs'),'xf').map(el=>num(el,'numFmtId',0)):[]
  const sheets:DataSheet[]=[]
  const seen=new Set<string>()
  let total=0
  for(const [index,sheet] of children(child(workbook,'sheets'),'sheet').entries()){
    if(attr(sheet,'state')==='veryHidden'||attr(sheet,'state')==='hidden')continue
    const file=rels.get(reference(sheet,'id'))??(rels.size?null:'xl/worksheets/sheet'+(index+1)+'.xml')
    if(!file||!files[file]||seen.has(file))continue
    seen.add(file)
    const {rows,x,y}=worksheet(files[file],strings,formats,from1904)
    if(!rows.length)continue
    total+=rows.length*rows[0].length
    if(total>SHEET_LIMITS.cells||sheets.length>=256)limit()
    sheets.push({rows,x,y,name:attr(sheet,'name','Sheet '+(index+1))})
  }
  return sheets
}
