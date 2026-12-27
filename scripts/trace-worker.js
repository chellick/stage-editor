// Compiled with the unmodified VTracer WASM payload by trace-assets.mjs.
let wasm
self.onmessage = async function({data}){
 try{
   if(!wasm){
     const result=await fetch('./vtracer_wasm_bg.wasm')
     if(!result.ok)throw Error('Missing trace runtime')
     const module=await WebAssembly.instantiate(await result.arrayBuffer(),__wbg_get_imports())
     wasm=module.instance.exports
     wasm.__wbindgen_start()
   }
   const {image,max,options}=data
   const bitmap=await createImageBitmap(image)
   const scale=Math.min(1,max/Math.max(bitmap.width,bitmap.height))
   const w=Math.max(2,Math.round(bitmap.width*scale))
   const h=Math.max(2,Math.round(bitmap.height*scale))
   const ctx=new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true})
   if(options.preset==='bw'){ctx.fillStyle='#FFFFFF';ctx.fillRect(0,0,w,h)}
   ctx.imageSmoothingQuality='high'
   ctx.drawImage(bitmap,0,0,w,h)
   bitmap.close()
   const pixels=ctx.getImageData(0,0,w,h)
   const svg=vectorize_rgba(new Uint8Array(pixels.data.buffer),w,h,options)
   const count=svg.match(/<path\b/g)?.length||0
   if(count>1200||svg.length>1250000){self.postMessage({error:'complex'});return}
   if(!count){self.postMessage({error:'blank'});return}
   self.postMessage({svg,count,w,h})
 }catch{self.postMessage({error:'unavailable'})}
}
