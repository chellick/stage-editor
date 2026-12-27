import {test,expect} from 'bun:test'
import {slideRange, printRange} from '../../engine/src/app/editor/slides/range'

test('respects written order, supports reversed ranges and keeps the first copy',()=>{
 expect(slideRange('4, 2–3, 5-1, 1',5)).toEqual([4,2,3,5,1])
 expect(slideRange(' 3—1; 4，5\n 2',5)).toEqual([3,2,1,4,5])
 expect(slideRange('',9)).toEqual([])
 expect(slideRange('3-3',3)).toEqual([3])
})
test('rejects malformed or out-of-bounds requests without expanding the whole document',()=>{
 for(const r of ['1-','-1','1,5', '0','1/2','1.5','1..2','2,,1','2,', '400', '4e0', '<svg>', '3-0', '1-999999']) expect(slideRange(r,4)).toBeNull()
 expect(slideRange('1-500,'.repeat(9999)+'1',500)).toBeNull()
})
test('compact printing round-trips any order of up to five slides and long sequences',()=>{
 function visit(order:number[]){
    expect(slideRange(printRange(order),5)).toEqual(order)
    for (let i=1;i<=5;i++) if(!order.includes(i))visit([...order,i])
 }
 visit([])
 const values=Array.from({length:500},(_,i)=>500-i)
 expect(printRange(values)).toEqual('500–1')
 expect(slideRange(printRange(values),500)).toEqual(values)
})
