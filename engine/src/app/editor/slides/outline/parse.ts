export type Layout='auto'|'cover'|'list'|'columns'|'split'|'statement'|'image'|'process'
export interface PlanSlide {id:string;title:string;body:string;notes:string;layout:Layout}
export const layouts:Layout[]=['auto','cover','list','columns','split','statement','image','process']
export const maxCards=120
export function card(title='',body='',notes='',layout:Layout='auto'):PlanSlide{
  return {id:crypto.randomUUID(),title,body,notes,layout}
}
function unformat(text:string){
  return text.replace(/!\[([^\]]*)\]\([^)]+\)/g,'$1').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
    .replace(/(\*\*|__|~~|\x60)(.+?)\1/g,'$2').trim()
}
const heading=/^#{1,4}\s+(.+)$/u
const boundary=/^(?:---+|___+|\f)$/u
const noteStart=/^(?:\?\?\?|:::?\s*(?:notes|заметки)|(?:notes|заметки(?: докладчика)?|speaker notes)\s*:)\s*(.*)$/iu
const bullet=/^(?:[-+*•‣–]\s+|\d{1,2}[.)]\s+)/u
export function linesOf(text:string){return text.split(/\r?\n/).map(s=>unformat(s.trim().replace(bullet,''))).filter(Boolean)}

/** Markdown headings, slide separators, speaker-note blocks and ordinary
 * paragraphs. Parsing never interprets HTML, fetches URLs or runs user text. */
export function parsePlan(raw:string):PlanSlide[]{
  const source=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/\x60{3}(?:md|markdown)?\s*$/gim,'').trim()
  if(!source)return []
  const rows=source.split('\n')
  const hasMarkers=rows.some(line=>heading.test(line.trim())||boundary.test(line.trim()))
  const hasList=rows.some(line=>bullet.test(line.trim()))
  if(!hasMarkers&&!hasList&&!rows.some(line=>noteStart.test(line)||line.trim().startsWith('>'))){
    const paragraphs=source.split(/\n\s*\n/).map(p=>p.trim()).filter(Boolean)
    if(paragraphs.length>1){
      return paragraphs.map(p=>{
        const lines=linesOf(p)
        const first=lines.shift()??''
        if(!lines.length&&first.length>90){
          const match=/^(.{12,82}?[.!?…])\s+([\s\S]*)$/u.exec(first)
          if(match)return card(match[1],match[2])
        }
        return card(first,lines.join('\n'))
      })
    }
  }
  const plan:PlanSlide[]=[]
  let current=card()
  let noteMode=false
  const push=()=>{
    if(current.title||current.body||current.notes)plan.push(current)
    current=card()
    noteMode=false
  }
  const append=(key:'notes'|'body',s:string)=>{if(s)current[key]+=(current[key]?'\n':'')+s}
  for(const raw of rows){
    const line=raw.trim()
    if(!line)continue
    if(boundary.test(line)){push();continue}
    const title=heading.exec(line)
    if(title){push();current.title=unformat(title[1]);continue}
    const notes=noteStart.exec(line)
    if(notes){noteMode=true;append('notes',notes[1]);continue}
    if(line.startsWith('>')){append('notes',line.slice(1).trim());continue}
    if(line===':::'&&noteMode){noteMode=false;continue}
    if(noteMode){append('notes',line);continue}
    const text=unformat(line.replace(bullet,''))
    if(!current.title&&!bullet.test(line))current.title=text
    else append('body',text)
  }
  push()
  if(rows.some(r=>heading.test(r.trim()))&&plan.length>1&&!heading.test(rows[0].trim())&&/^.+[:：]$/u.test(plan[0].title)&&!plan[0].body&&!plan[0].notes)plan.shift()
  return plan
}
export function serializePlan(cards:PlanSlide[]){
  return cards.map(c=>['# '+c.title,...linesOf(c.body).map(s=>'- '+s),...c.notes.split('\n').filter(Boolean).map(s=>'> '+s)].join('\n')).join('\n\n')
}


// Compare literal data, without asking the model to review its own predictions.
// The warning is advisory. It never rewrites names, values, units or dates.
const numericToken=/[−-]?\d+(?:[,.]\d+)?(?:[\u00A0\u202F]\d{3})*(?:[ \u00A0\u202F]?%)?/gu
export function unverifiedFigures(source:string,draft:string){
  const key=(value:string)=>value.replace(/\s+/gu,'').replace('−','-').replace(',','.')
  const supplied=new Set((source.match(numericToken)??[]).map(key))
  const extra=new Map<string,string>()
  for(const match of draft.matchAll(numericToken)){
    const value=key(match[0])
    if(!supplied.has(value))extra.set(value,match[0])
    if(extra.size>=8)break
  }
  return [...extra.values()]
}
