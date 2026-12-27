import {SHEET_LIMITS,type DataSheet} from '@open-pencil/core/io'

export function columnName(index:number){
  let result=''
  for(let n=index+1;n>0;n=Math.floor((n-1)/26))result=String.fromCharCode(65+(n-1)%26)+result
  return result
}
function columnIndex(label:string){
  let result=0
  for(const ch of label)result=result*26+ch.charCodeAt(0)-64
  return result-1
}
export function withinLimits(height:number,width:number){
  return height>0&&width>0&&width<=SHEET_LIMITS.columns&&height<=SHEET_LIMITS.rows&&height*width<=SHEET_LIMITS.cells
}
export function rangeLabel(sheet:DataSheet){const x=sheet.x??0,y=sheet.y??0;return columnName(x)+(1+y)+':'+columnName(x+(sheet.rows[0]?.length??1)-1)+(sheet.rows.length+y)}
export function readRange(sheet:DataSheet,value:string){
  const matched=/^\$?([A-Z]{1,3})\$?([1-9]\d{0,6})(?::\$?([A-Z]{1,3})\$?([1-9]\d{0,6}))?$/.exec(value.trim().toUpperCase())
  if(!matched)return null
  const x=columnIndex(matched[1])-(sheet.x??0),y=Number(matched[2])-1-(sheet.y??0)
  const right=columnIndex(matched[3]??matched[1])+1-(sheet.x??0),bottom=Number(matched[4]??matched[2])-(sheet.y??0)
  if(x<0||y<0||x>=right||y>=bottom||right>sheet.rows[0].length||bottom>sheet.rows.length)return null
  return sheet.rows.slice(y,bottom).map(row=>row.slice(x,right))
}
export function pasteCells(base:string[][],rows:string[][],row:number,col:number){
  const h=Math.max(base.length,row+rows.length),w=Math.max(base[0].length,col+rows[0].length)
  if(!withinLimits(h,w))return null
  return Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>rows[i-row]?.[j-col]??base[i]?.[j]??''))
}
