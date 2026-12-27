import * as v from 'valibot'

/** Text is kept literally. A pasted cell never becomes an executable spreadsheet formula. */
export const TABLE_LIMITS={rows:256,columns:32,cells:1500,characters:2048} as const
const hex=v.pipe(v.string(),v.regex(/^#[0-9a-f]{6}$/i))
const positive=(max:number)=>v.pipe(v.number(),v.finite(),v.minValue(0.001),v.maxValue(max))
const size=v.pipe(v.number(),v.finite(),v.minValue(1),v.maxValue(2048))
const alignment=v.picklist(['left','center','right'])
const span=(max:number)=>v.pipe(v.number(),v.integer(),v.minValue(1),v.maxValue(max))
const cellStyle=v.object({
  rowSpan:v.optional(span(TABLE_LIMITS.rows)),
  colSpan:v.optional(span(TABLE_LIMITS.columns)),
  fill:v.optional(hex),ink:v.optional(hex),bold:v.optional(v.boolean()),
  font:v.optional(v.pipe(v.string(),v.maxLength(128))),
  size:v.optional(size),align:v.optional(alignment),
  border:v.optional(hex),line:v.optional(positive(2048)),
  margin:v.optional(v.pipe(v.number(),v.finite(),v.minValue(0),v.maxValue(1e8)))
})
const text=v.pipe(v.string(),v.maxLength(TABLE_LIMITS.characters))
const row=v.pipe(v.array(text),v.minLength(1),v.maxLength(TABLE_LIMITS.columns))
export const tableSchema=v.pipe(v.object({
  rows:v.pipe(v.array(row),v.minLength(1),v.maxLength(TABLE_LIMITS.rows)),
  header:v.boolean(),banded:v.boolean(),lines:v.picklist(['all','rows','none']),
  align:v.picklist(['auto','left','center','right']),
  color:hex,fontSize:size,
  widths:v.optional(v.pipe(v.array(positive(1e8)),v.maxLength(TABLE_LIMITS.columns))),
  heights:v.optional(v.pipe(v.array(positive(1e8)),v.maxLength(TABLE_LIMITS.rows))),
  cells:v.optional(v.record(v.pipe(v.string(),v.regex(/^\d{1,3}:\d{1,2}$/)),cellStyle))
}),v.check(data=>{
  const columns=data.rows[0].length
  if(columns*data.rows.length>TABLE_LIMITS.cells||data.rows.some(r=>r.length!==columns))return false
  if(data.widths&&data.widths.length!==columns)return false
  if(data.heights&&data.heights.length!==data.rows.length)return false
  const cells=Object.entries(data.cells??{})
  if(cells.length>TABLE_LIMITS.cells)return false
  const covered=new Set<string>()
  for(const [key,cell] of cells){
    const [y,x]=key.split(':').map(Number)
    const bottom=y+(cell.rowSpan??1),right=x+(cell.colSpan??1)
    if(bottom>data.rows.length||right>columns)return false
    for(let i=y;i<bottom;i++)for(let j=x;j<right;j++){
      const target=i+':'+j
      if(covered.has(target))return false
      covered.add(target)
    }
  }
  return true
}))

export type SlideTable=v.InferOutput<typeof tableSchema>
export type TableCellStyle=v.InferOutput<typeof cellStyle>
