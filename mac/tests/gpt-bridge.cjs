'use strict'
const {ask,readProposal,valid}=require('../gpt.cjs')
const assert=require('node:assert/strict')
const fields=[{id:'t1',slide:1,kind:'text',value:'A long title',editable:true},{id:'n1',slide:1,kind:'notes',value:'',editable:false}]
const request={id:'gpt-test-01',prompt:'Change the title to exactly Blue skies',fields,source:'',history:[]}
const reply={message:'Draft',changes:[{id:'t1',text:'Blue skies'}],slides:[]}
assert(valid(request))
assert(!valid({...request,fields:[{...fields[0],value:'A'.repeat(36001)}]}))
assert(!valid({...request,prompt:' '}))
assert.deepEqual(readProposal(JSON.stringify(reply),fields),reply)
for(const changes of [[{id:'t2',text:'Hidden'}],[{id:'n1',text:'Locked'}],[...reply.changes,...reply.changes],[{id:'t1',text:''}]]){
 assert.equal(readProposal(JSON.stringify({...reply,changes}),fields).error,'invalid')
}
assert.equal(readProposal('not json',fields).error,'invalid')
console.log('PASS invalid, locked, unknown, duplicate and oversized suggestions blocked')
if(process.argv.includes('--online'))ask(request,new AbortController().signal).then(response=>{
 console.log(response.error||response.changes)
 assert.deepEqual(response.changes,reply.changes)
 console.log('PASS GPT test on synthetic text')
}).catch(e=>{console.error(e);process.exitCode=1})
