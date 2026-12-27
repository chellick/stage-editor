import {describe,it,expect} from 'bun:test'
import {join,simplify,heal,merge,reverse,endpoints} from '../../engine/src/app/editor/slides/commands/paths'
function line(points:number[][]) {
 const vertices=points.map(([x,y])=>({x,y}))
 const segments=vertices.slice(1).map((_,i)=>({start:i,end:i+1,tangentStart:{x:0,y:0},tangentEnd:{x:0,y:0}}))
 return {vertices,segments,regions:[]}
}
describe('Slide vector commands',()=>{
 it('closes the right loop with one new edge and mirrored tangents',()=>{
   const p=line([[0,0],[4,0],[4,4],[0,4]])
   const joined=join(p,[0,3],true)
   expect(joined?.regions[0].loops).toEqual([[0,1,2,3]])
   expect(joined?.segments[3].tangentStart.x).toBeCloseTo(-4/3)
   expect(joined?.segments[3].tangentEnd.x).toBeCloseTo(-4/3)
   expect(p.segments.length).toBe(3)
   expect(joined&&reverse(reverse(joined))).toEqual(joined)
 })
 it('keeps disjoint chains open and rejects duplicate or branch points',()=>{
   const p=line([[0,0],[1,1],[2,2],[3,3],[6,2]])
   p.segments.splice(1,1)
   expect(join(p,[1,2])?.regions.length).toBe(0)
   expect(endpoints(p,[0,3])).toBeUndefined()
   expect(join(p,[0,1])).toBeNull()
   expect(join(p,[1,1])).toBeNull()
   expect(join(p,[0,-1])).toBeNull()
   expect(join(p,[0,2,4])).toBeNull()
 })
 it('merges to the midpoint without losing the closed fill',()=>{
   const p=line([[8,6],[24,4],[17,28],[4,4]])
   const next=merge(p,[0,3])
   expect(next?.vertices[2]).toEqual({x:6,y:5})
   expect(next?.regions[0].loops[0]).toEqual([0,1,2])
   expect(next?.segments.map(({start,end})=>[start,end])).toEqual([[2,0],[0,1],[1,2]])
 })
 it('keeps curves, corners and extrema intact while redundant points are removed',()=>{
   const p=line([[0,0],[1,0],[3,0],[4,0],[4,4],[4,9],[4,7]])
   p.segments[3].tangentEnd.x=1
   const next=simplify(p,new Set())
   expect(next?.vertices).toEqual([p.vertices[0],...p.vertices.slice(3)])
   expect(next?.segments.length).toBe(4)
   expect(simplify(p,new Set([3,5]))).toBeNull()
   expect(heal(p,[3])?.vertices).toHaveLength(6)
 })
})
