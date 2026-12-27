import {describe,expect,test} from 'bun:test'
import type {Fill} from '@open-pencil/scene-graph'
import {readMediaAppearance,withMediaAppearance} from '@open-pencil/scene-graph/slides'
const hash='1234'.repeat(10),another='abcd'.repeat(10)
const overlay={r:.8,g:.9,b:.2,a:.44}
const effect={hash,overlay,blur:20}
const fills:Fill[]=[{type:'IMAGE',imageHash:hash,visible:true,color:overlay,opacity:1}]
const original={fills,pluginData:[]}
const node={fills,pluginData:withMediaAppearance(original,effect)}

describe('Media appearance',()=>{
 test('Look is limited to the source fill',()=>{
   expect(readMediaAppearance(node)).toEqual(effect)
   expect(readMediaAppearance(node,{...fills[0],imageHash:another})).toBeNull()
   expect(readMediaAppearance(node,{...fills[0],visible:false})).toBeNull()
   expect(readMediaAppearance(node,{...fills[0],type:'SOLID'})).toBeNull()
 })
 test('Poster changes and decoration do not break video ownership',()=>{
   expect(readMediaAppearance(node,{...fills[0],type:'VIDEO',videoHash:hash,imageHash:another})).toEqual(effect)
   expect(readMediaAppearance(node,{...fills[0],type:'VIDEO',videoHash:another})).toBeNull()
 })
 test('No residual data when switched off',()=>{
   expect(withMediaAppearance(node,null)).toEqual([])
   expect(withMediaAppearance(node,{...effect,blur:0,overlay:{...overlay,a:0}})).toEqual([])
   expect(readMediaAppearance(original)).toBeNull()
 })
 test('Rejects malformed third party values',()=>{
  for(const entry of [{blur:-11},{blur:101},{blur:Infinity},{hash:'123'},{overlay:{...overlay,a:-.01}},{overlay:{...overlay,r:2}}]){
    const data=withMediaAppearance(node,{...effect,...entry})
    expect(readMediaAppearance({fills,pluginData:data})).toBeNull()
  }
 })
})
