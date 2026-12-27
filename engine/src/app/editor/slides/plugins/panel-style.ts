/** A local substitute for the legacy plugin starter stylesheet. No URL loads in a panel. */
const legacy =
  /<link\b[^>]*\bhref\s*=\s*["']https:\/\/static\.figma\.com\/api\/figma-extension-api-[\d.]+\.css["'][^>]*>/gi
const base = `<style>body{font:12px/1.5 Inter,system-ui,sans-serif;color:var(--figma-color-text,#222);background:var(--figma-color-bg,white);margin:16px}
h2{font-size:14px}button,input,textarea,select{font:inherit;border:1px solid #9995;color:inherit;background:transparent;border-radius:6px;padding:5px 9px;margin:2px}
button{color:#fff;background:#1879ce;border-color:transparent;cursor:pointer}button:disabled{opacity:.55}input{max-width:90%}</style>`
// A sandboxed panel cannot hand its native OS drag session to the editor.
// Keep draggable elements in the panel. Only pointer coordinates travel out
// and back. A panel decides what file, if any, to include in pluginDrop.
const panelDrag = `<script>(()=>{
 let source,transfer
 window.addEventListener('dragstart',e=>{
   const el=e.target instanceof Element?e.target.closest('[draggable="true"]'):null
   if(!el||!e.isTrusted)return
   source=el
   transfer=e.dataTransfer
   e.preventDefault()
   parent.postMessage({stageBeginDrag:true},'*')
 },true)
 window.addEventListener('message',e=>{
   if(e.source!==parent||!source||!e.data?.stageEndDrag)return
   const {x,y,inside}=e.data.stageEndDrag
   const target=source
   source=undefined
   target.dispatchEvent(new DragEvent('dragend',{bubbles:true,cancelable:false,clientX:x,clientY:y,
     dataTransfer:transfer,view:inside?window:parent}))
   transfer=undefined
 })
})()</script>`
export function preparePanel(html: string, theme?: 'dark' | 'light') {
  const document = html.replace(legacy, base) + (html.includes('pluginDrop') ? panelDrag : '')
  if (!theme) return document
  const dark = theme === 'dark'
  const body = `<style>:root{color-scheme:${theme};--figma-color-bg:${dark ? '#2c2c2c' : '#fff'};--figma-color-bg-secondary:${dark ? '#383838' : '#f5f5f5'};--figma-color-bg-tertiary:${dark ? '#444' : '#e6e6e6'};--figma-color-bg-hover:var(--figma-color-bg-secondary);--figma-color-bg-selected:${dark ? '#223c52' : '#e5f4ff'};--figma-color-bg-component:${dark ? '#9747ff' : '#8638e5'};--figma-color-bg-component-hover:#7c2ede;--figma-color-bg-component-pressed:#681abb;--figma-color-text-oncomponent:white;--figma-color-icon-oncomponent:white;--figma-color-text-component:${dark ? '#d9b8ff' : '#7432bd'};--figma-color-border-component:#9747ff;--figma-color-icon-component:var(--figma-color-text-component);--figma-color-bg-brand:#0d99ff;--figma-color-bg-brand-hover:#007be5;--figma-color-bg-disabled:#b3b3b3;--figma-color-bg-danger:#f24822;--figma-color-border:${dark ? '#454545' : '#e6e6e6'};--figma-color-border-brand:#0d99ff;--figma-color-border-selected:#0d99ff;--figma-color-text:${dark ? '#fff' : '#191919'};--figma-color-text-secondary:${dark ? '#b3b3b3' : '#666'};--figma-color-text-tertiary:#999;--figma-color-text-brand:#007be5;--figma-color-text-onbrand:white;--figma-color-text-disabled:#b3b3b3;--figma-color-icon:var(--figma-color-text);--figma-color-icon-secondary:var(--figma-color-text-secondary);--figma-color-icon-brand:#0d99ff}body{background:var(--figma-color-bg);color:var(--figma-color-text)}</style><script>document.documentElement.classList.add('figma-${theme}')</script>`
  return /<head[\s>]/i.test(document)
    ? document.replace(/<head[^>]*>/i, (match) => match + body)
    : body + document
}
