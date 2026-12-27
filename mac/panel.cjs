'use strict'
// The panel has an opaque, sandboxed origin. Its document is independent of the app
// resource origin and has no preload, URL credentials, network permissions or files.
const panelURL = 'stage://plugin/panel'
const csp = [
  "default-src 'none'", "style-src 'unsafe-inline'", "script-src 'unsafe-inline'",
  "font-src data: blob:", "img-src data: blob:", "base-uri 'none'", "form-action 'none'",
  "connect-src 'none'", "worker-src 'none'", "frame-src 'none'", "object-src 'none'",
  // Deliver local form submit events. form-action remains none for all destinations.
  "sandbox allow-scripts allow-forms", "frame-ancestors stage://app"
].join('; ')
const page = `<!doctype html><meta charset="UTF-8"><script>
function start(e) {
  if (e.source!==parent || typeof e.data?.stageHTML!=='string') return
  removeEventListener('message',start)
  document.open()
  document.write(e.data.stageHTML)
  document.close()
  parent.postMessage({stageReady:true},'*')
}
addEventListener('message',start)
parent.postMessage({stageInit:true},'*')
</script>`
function pluginPage() {
  return new Response(page,{headers:{
    'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':csp,
    'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer', 'Cache-Control':'no-store'
  }})
}
module.exports={panelURL,pluginPage}
