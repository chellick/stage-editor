'use strict'
const assert=require('node:assert/strict')
const {validRun,validModel,parseReply}=require('../codex.cjs')
const {ask}=require('../gpt.cjs')
const req={id:'codex-design-001',input:'{}',model:'gpt-6.3-astra',images:[],tools:['get_slide']}
assert.ok(validRun(req))
for (const model of ['--model','test/path','name\ncmd','bad model','x'.repeat(150),{},null])
  assert.equal(validModel(model),false)
assert.equal(validRun({...req,images:[{mediaType:'image/svg+xml',data:'AA=='}]}),false)
assert.equal(validRun({...req,images:[{mediaType:'image/png',data:'file:///tmp/image.png'}]}),false)
assert.equal(validRun({...req,input:'x'.repeat(640001)}),false)
assert.equal(parseReply('{"text":"","calls":[{"name":"other","arguments":"{}"}]}',req.tools).error,'invalid')
assert.equal(parseReply('{"text":"","calls":[{"name":"get_slide","arguments":"[]"}]}',req.tools).error,'invalid')
console.log('PASS model, image, tool and size validation')
if(process.argv.includes('--online')){
 const run=async()=>{
  const text='Use get_slide exactly once with the number 7. Do not write any other text.'
  const input=JSON.stringify({messages:[{role:'user',content:[{type:'text',text}]}],tools:[{name:'get_slide',description:'Read the slide by number',inputSchema:{type:'object',properties:{number:{type:'integer'}},required:['number']}}]})
  const result=await ask({...req,input},new AbortController().signal,true)
  if(result.error)throw Error(result.error)
  assert.equal(result.calls.length,1)
  assert.equal(result.calls[0].name,req.tools[0])
  assert.equal(JSON.parse(result.calls[0].arguments).number,7)
  console.log('PASS Codex CLI proposed a typed tool request with model',req.model)
 }
 run().catch(error=>{console.error(error);process.exitCode=1})
}
