import type { VectorNetwork, VectorSegment, VectorVertex } from '@open-pencil/scene-graph'
import { removeVertex } from '@open-pencil/core/vector'

type Path = Pick<VectorNetwork,'segments'|'vertices'>
const other=(segment:VectorSegment,index:number)=>segment.start===index ? segment.end : segment.start
const tangent=(segment:VectorSegment,index:number)=>segment.start===index ? segment.tangentStart : segment.tangentEnd
const incident=(path:Path,index:number)=>path.segments.filter(segment=>segment.start===index||segment.end===index)

export function endpoints(path:Path,points:Iterable<number>) {
  const [a,b,c]=points
  if(a===undefined||b===undefined||c!==undefined||a===b||!path.vertices[a]||!path.vertices[b])return
  const ar=incident(path,a),br=incident(path,b)
  if(ar.length>1||br.length>1||ar[0]&&ar[0]===br[0])return
  return {a,b}
}

function continuation(path:Path,index:number,scale:number) {
  const segment=incident(path,index).at(0)
  if(!segment)return {x:0,y:0}
  const own=path.vertices[index]
  const neighbour=path.vertices[other(segment,index)]
  const handle=tangent(segment,index)
  const {x,y}=Math.hypot(handle.x,handle.y)>0.001 ? handle : {x:neighbour.x-own.x,y:neighbour.y-own.y}
  const length=Math.hypot(x,y)
  const ratio=length>1e-8 ? -scale/length : 0
  return {x:x*ratio,y:y*ratio}
}

// Follow existing segments, retaining their indices, so closing an open path
// creates an actual fill region. Disjoint paths stay open when joined.
function existingRoute(path:Path,a:number,b:number) {
  const edges:number[][]=path.vertices.map(()=>[])
  path.segments.forEach((s,i)=>{edges[s.start].push(i);edges[s.end].push(i)})
  const visited=new Map<number,number>([[a,-1]])
  const queue=[a]
  for(const cursor of queue){
    if(cursor===b)break
    for(const slot of edges[cursor]){
      const next=other(path.segments[slot],cursor)
      if(!visited.has(next)){visited.set(next,slot);queue.push(next)}
    }
  }
  const route:number[]=[]
  for(let cursor=b;cursor!==a;){
    const edge=visited.get(cursor)
    if(edge===undefined)return []
    route.push(edge)
    cursor=other(path.segments[edge],cursor)
  }
  return route.reverse()
}
export function join(path:VectorNetwork,selected:Iterable<number>,smooth=false):VectorNetwork|null {
  const ends=endpoints(path,selected)
  if(!ends)return null
  const {a,b}=ends, p=path.vertices[a], q=path.vertices[b]
  const k=Math.hypot(p.x-q.x,p.y-q.y)/3
  const route=existingRoute(path,a,b)
  const edge={start:a,end:b,tangentStart:continuation(path,a,smooth?k:0),tangentEnd:continuation(path,b,smooth?k:0)}
  const regions=[...path.regions]
  if(route.length>1)regions.push({windingRule:'NONZERO',loops:[[...route,path.segments.length]]})
  return {vertices:path.vertices,segments:[...path.segments,edge],regions}
}

export function merge(path:VectorNetwork,selected:Iterable<number>):VectorNetwork|null{
  const ends=endpoints(path,selected)
  if(!ends)return null
  const {a,b}=ends,p=path.vertices[a],q=path.vertices[b]
  const route=existingRoute(path,a,b)
  const remap=(i:number)=>{const index=i===a?b:i;return index>a?index-1:index}
  const vertices=path.vertices.filter((_,i)=>i!==a)
  vertices[remap(b)]={...q,x:(p.x+q.x)/2,y:(p.y+q.y)/2}
  const segments=path.segments.map(s=>({...s,start:remap(s.start),end:remap(s.end)}))
  const regions=[...path.regions]
  if(route.length>1)regions.push({windingRule:'NONZERO',loops:[route]})
  return {vertices,segments,regions}
}

export function heal(path:VectorNetwork,selected:Iterable<number>){
  let next=path
  for(const index of [...selected].sort((a,b)=>b-a)){
    if(next.vertices.length<3)break
    if(next.vertices[index])next=removeVertex(next,index)??next
  }
  return next===path?null:next
}

function collinear(a:VectorVertex,b:VectorVertex,c:VectorVertex) {
  const x=c.x-a.x,y=c.y-a.y
  const projection=(b.x-a.x)*x+(b.y-a.y)*y
  const length=Math.hypot(x,y)
  return projection>0&&projection<length*length&&Math.abs((b.x-a.x)*y-(b.y-a.y)*x)<0.001*length
}
const straight=(s:VectorSegment)=>!(s.tangentStart.x||s.tangentStart.y||s.tangentEnd.x||s.tangentEnd.y)

/** Collapse only redundant points, never a corner or a Bézier handle. */
export function simplify(path:VectorNetwork,selected:ReadonlySet<number>){
  const adj:VectorSegment[][]=path.vertices.map(()=>[])
  path.segments.forEach(s=>{adj[s.start].push(s);adj[s.end].push(s)})
  const drop:number[]=[]
  for(const [i,pair] of adj.entries()){
    if(selected.size&&!selected.has(i))continue
    if(pair.length!==2||!pair.every(straight))continue
    const a=path.vertices[other(pair[0],i)],b=path.vertices[i],c=path.vertices[other(pair[1],i)]
    if(collinear(a,b,c))drop.push(i)
  }
  return heal(path,drop)
}

export function reverse(path:VectorNetwork):VectorNetwork{
  return {vertices:path.vertices,segments:path.segments.map(s=>({
    start:s.end,end:s.start,tangentStart:s.tangentEnd,tangentEnd:s.tangentStart
  })),regions:path.regions.map(r=>({...r,loops:r.loops.map(loop=>[...loop].reverse())}))}
}
