// Bundle at build time. The editor loads this worker only when TeX is opened.
import {mathjax} from 'mathjax-full/js/mathjax.js'
import {TeX} from 'mathjax-full/js/input/tex.js'
import {SVG} from 'mathjax-full/js/output/svg.js'
import {liteAdaptor} from 'mathjax-full/js/adaptors/liteAdaptor.js'
import {RegisterHTMLHandler} from 'mathjax-full/js/handlers/html.js'
import 'mathjax-full/js/input/tex/ams/AmsConfiguration.js'
import 'mathjax-full/js/input/tex/boldsymbol/BoldsymbolConfiguration.js'
import 'mathjax-full/js/input/tex/braket/BraketConfiguration.js'
import 'mathjax-full/js/input/tex/cancel/CancelConfiguration.js'
import 'mathjax-full/js/input/tex/cases/CasesConfiguration.js'
import 'mathjax-full/js/input/tex/color/ColorConfiguration.js'
import 'mathjax-full/js/input/tex/mathtools/MathtoolsConfiguration.js'
import 'mathjax-full/js/input/tex/newcommand/NewcommandConfiguration.js'
import 'mathjax-full/js/input/tex/physics/PhysicsConfiguration.js'

const adaptor=liteAdaptor()
RegisterHTMLHandler(adaptor)
const output=new SVG({fontCache:'none'})
output.font.defineChars('normal',INTER_GLYPHS)
const packages=['base','ams','mathtools','boldsymbol','braket','cancel','cases','color','newcommand','physics']
const shapes=new Set(['g','path','rect','line','polygon','polyline','circle','ellipse'])
const numbers=new Set(['x','y','x1','y1','x2','y2','cx','cy','r','rx','ry','width','height','stroke-width','opacity','fill-opacity','stroke-opacity'])
const delimiters=[['$$','$$'],['\\[','\\]'],['\\(','\\)'],['$','$']]
function unwrap(text){
  text=text.trim()
  for(const [a,b] of delimiters)if(text.startsWith(a)&&text.endsWith(b)&&text.length>=a.length+b.length)
    return text.slice(a.length,-b.length).trim()
  return text
}
function convert({text,display,ink,size}) {
  const tex=unwrap(text)
  if(!tex)throw Error('empty')
  if(tex.length>6000||!(size>=8&&size<=400)||!/^#[0-9a-f]{6}$/i.test(ink))throw Error('limits')
  // An expression gets its own macros and counters. No HTML, URL, autoload or file extensions.
  const input=new TeX({packages,maxBuffer:16000,maxMacros:1500,formatError:(_,err)=>{throw err}})
  const doc=mathjax.document('',{InputJax:input,OutputJax:output})
  const container=doc.convert(tex,{display,em:16,ex:8,containerWidth:1600})
  const root=adaptor.firstChild(container)
  const [x,y,w,h]=String(adaptor.getAttribute(root,'viewBox')).split(/\s+/).map(Number)
  if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0||Math.max(w,h)>600000)throw Error('limits')
  // Rebuild a geometry-only SVG. The preview, download and editable paths use the same source.
  let count=0,bytes=0
  function shape(node,depth) {
    if(depth>100)throw Error('limits')
    const tag=adaptor.kind(node)
    if(tag==='text')throw Error('glyph')
    if(!shapes.has(tag))throw Error('unsupported')
    if(tag!=='g'&&++count>1800)throw Error('limits')
    let attrs=''
    for(const entry of adaptor.allAttributes(node)) {
      const key=entry.name
      let value=String(entry.value)
      if(key==='fill'||key==='stroke') {
        if(value==='currentColor')value=ink
        if(!/^(?:#[0-9a-f]{3,8}|[a-z]+|rgba?\([\d., %]+\))$/i.test(value))throw Error('unsupported')
      } else if(numbers.has(key)){
        if(!Number.isFinite(Number(value)))throw Error('unsupported')
      } else if(key==='d'||key==='points'){
        if(!/^[a-z0-9., +\s-]*$/i.test(value))throw Error('unsupported')
      } else if(key==='transform'){
        if(!/^(?:(?:translate|scale|rotate|matrix|skewX|skewY)\([0-9.,eE +\-]+\)\s*)+$/.test(value))throw Error('unsupported')
      } else continue
      attrs+=' '+key+'="'+value+'"'
    }
    bytes+=attrs.length
    if(bytes>2500000)throw Error('limits')
    const children=adaptor.childNodes(node).map(n=>shape(n,depth+1)).join('')
    return '<'+tag+attrs+(children?'>'+children+'</'+tag+'>':'/>')
  }
  const body=adaptor.childNodes(root).map(n=>shape(n,0)).join('')
  if(!count)throw Error('empty')
  const margin=35
  const view=[x-margin,y-margin,w+2*margin,h+2*margin]
  const width=view[2]*size/1000,height=view[3]*size/1000
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="'+view.join(' ')+'">'+body+'</svg>'
  return {svg,w:width,h:height,count}
}
self.onmessage=({data:{id,options}})=>{
  try{self.postMessage({id,art:convert(options)})}
  catch(error){self.postMessage({id,error:String(error.message||'syntax').slice(0,180)})}
}
