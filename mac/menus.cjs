'use strict'
const { app, Menu, BrowserWindow } = require('electron')

const {tr,language,setLocale}=require('./locale.cjs')
const roles={cut:'Cut',copy:'Copy',paste:'Paste',pasteAndMatchStyle:'Paste and Match Style',selectAll:'Select All',recentDocuments:'Open Recent',clearRecentDocuments:'Clear Menu',windowMenu:'Window'}
const clean=s=>String(s??'').replace(/[\x00-\x1f]/g,'').slice(0,120)
const appearances=[['light','Light'],['dark','Dark'],['auto','Use System Setting']]
let theme='auto'
function syncThemeMenu(mode){
  theme=mode
  const entry=Menu.getApplicationMenu()?.getMenuItemById('theme-'+mode)
  if(entry&&!entry.checked)entry.checked=true
}
function localize(items){
  return items.map(({label,submenu,...item})=>{
    if(item.id?.startsWith('canvas:'))return {...item,label,submenu}
    const title=label||roles[item.role]
    return {...item,...(title?{label:tr(title)}:{}),...(submenu?{submenu:localize(submenu)}:{})}
  })
}

/** Only trusted top-frame menu items are sent here. Never turn arbitrary labels
 * into accelerators, selectors or OS actions. Each click returns an opaque id. */
function readGroups(groups,dispatch){
  const copy=(entries,depth)=>{
    if(depth>3||!Array.isArray(entries))return []
    const result=[]
    for(const entry of entries.slice(0,80)){
      if(entry===null){result.push({type:'separator'});continue}
      const label=clean(entry.label)
      if(!label)continue
      if(entry.children){
        const submenu=copy(entry.children,depth+1)
        if(submenu.length)result.push({label,submenu})
      }else if(typeof entry.id==='string'&&/^[a-zA-Z0-9._-]{1,90}$/.test(entry.id)){
        const id='canvas:'+entry.id
        const options=typeof entry.checked==='boolean'?{type:'checkbox',checked:entry.checked}:{}
        result.push({id,label,...options,enabled:!entry.disabled,click:()=>dispatch(id)})
      }
    }
    return result
  }
  if(!Array.isArray(groups))return []
  const result=[]
  for(const g of groups.slice(0,6)){
    if(!g||typeof g.label!=='string')continue
    const submenu=copy(g.items,0)
    if(submenu.length)result.push({label:clean(g.label),submenu})
  }
  return result
}

let signature=''
function installMenu(dispatch,locale=app.getLocale(),groups=[],design=false) {
  setLocale(locale)
  const extra=readGroups(groups,dispatch)
  const next=language()+String(design)+JSON.stringify(extra,(k,v)=>k==='enabled'||k==='checked'?undefined:v)
  const existing=Menu.getApplicationMenu()
  if(next===signature&&existing){
    const patch=items=>{
      for(const entry of items){
        if(entry.submenu){patch(entry.submenu);continue}
        if(!entry.id)continue
        const current=existing.getMenuItemById(entry.id)
        if(!current)continue
        if(current.enabled!==entry.enabled)current.enabled=entry.enabled
        if(entry.type==='checkbox'&&current.checked!==entry.checked)current.checked=entry.checked
      }
    }
    patch(extra)
    return
  }
  signature=next
  function action(label, command, accelerator) {
    return { id:'action:'+label,label, accelerator, click: () => dispatch(command) }
  }
  const divider = { type: 'separator' }
  const layout = [
    {
      label: app.name,
      submenu: [
        { role: 'about' }, divider, action('Settings…', 'settings', 'CmdOrCtrl+,'),
        action('Fonts…', 'fonts'), divider, { role: 'services' }, divider,
        { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, divider, { role: 'quit' }
      ]
    },
    { label: 'File', submenu: [
      action('New slide deck', 'new', 'CmdOrCtrl+N'),
      action('New design file', 'new-design', 'CmdOrCtrl+Alt+N'),
      action('Open…', 'open', 'CmdOrCtrl+O'),
      action('Join a document…','edit-join'),
      ...design ? [] : [action('Import outline…','outline'),action('Import PDF pages…','import-pdf')],
      { role: 'recentDocuments', submenu: [{ role: 'clearRecentDocuments' }] },
      divider,
      action('Save', 'save', 'CmdOrCtrl+S'), action('Save as…', 'save-as', 'CmdOrCtrl+Shift+S'),
      divider,
      ...design ? [action('Export selection as PNG…','png'),action('Export prototype…','export-flow')] : [
      action('Save to version history…','version-new','CmdOrCtrl+Alt+S'),
      action('Show version history','versions'),divider,
      action('Check presentation…','preflight'),
      action('Export PDF…', 'pdf'), action('Export PowerPoint…', 'pptx'),
      action('Export interactive HTML…', 'offline'), action('Export video…','movie'), action('Export slides as PNG…', 'png')], divider,
      { id:'action:Close tab',label: 'Close tab', accelerator: 'CmdOrCtrl+W', click() {
        const win = BrowserWindow.getFocusedWindow()
        if (win?.getParentWindow()) win.close()
        else dispatch('close')
      } }
    ] },
    { label: 'Edit', submenu: [
      // Let the canvas own its keys. Menu clicks are sent to the same editor commands.
      action('Undo', 'undo'), action('Redo', 'redo'), divider,
      {role:'cut'}, {role:'copy'}, {role:'paste'}, {role:'pasteAndMatchStyle'},
      {role:'selectAll'}, divider, action('Find…','find','CmdOrCtrl+F')
    ] },
    { label:'View', submenu:[
      ...design ? [action('Hide UI','toggle-ui'),divider] : [action('Slide view','slide-view'), action('Grid view','grid-view'),
      action('Design mode','design'),action('Actions…','actions'), divider],
      {label:'Theme',submenu:appearances.map(([mode,label])=>({
        id:'theme-'+mode,label,type:'radio',checked:theme===mode,click:()=>dispatch('theme-'+mode)
      }))},
      ...design ? [divider] : [action('Minimize UI','minimize'),action('Hide UI','toggle-ui'),divider],
      action('Zoom to fit','fit'), action('Zoom in','zoom-in'), action('Zoom out','zoom-out'),
      divider, {role:'togglefullscreen'}
    ] },
    design ? { label: 'Design', submenu: [
      action('Add screen…','add-screen'),action('Place image…', 'image','CmdOrCtrl+Shift+K'),divider,
      action('Prototype','design-prototype'), action('Preview prototype','present','CmdOrCtrl+Alt+Return'),
      action('Preview components','component-preview','CmdOrCtrl+Shift+Return')
    ] } : { label: 'Slide', submenu: [
      action('Edit together…','edit-host'),
      action('Chat with Codex','gpt'), action('Local assistant…','assistant'),action('Edit text…','writer'),action('Replace fonts…','replace-fonts'),action('Check spelling…','spelling'),
      action('New blank slide', 'add'), action('Choose layout…', 'templates'),
      action('Place image…', 'image','CmdOrCtrl+Shift+K'), action('Place video or audio…','media'),
      action('Insert chart…','chart'), action('Insert table…','table'),
      divider, action('Present', 'present', 'CmdOrCtrl+Alt+Return'),
      action('Present from start', 'present-all', 'CmdOrCtrl+Shift+Return'),
      action('Present with notes', 'notes','CmdOrCtrl+Alt+Shift+Return'),action('Rehearse timings','rehearse')
    ] },
    ...extra,
    ...design ? [] : [{ label: 'Plugins', submenu: [
      action('Manage plugins…','plugins'), action('Run last plugin', 'rerun', 'CmdOrCtrl+Alt+P'),divider,
      action('LaTeX formula…','tex'), action('QR code…','qr'), action('Vectorize image…','trace'), action('SVG patterns…','pattern'), action('Mesh gradient…','mesh')
    ] }],
    {label:'Libraries',submenu:[
       ...design ? [] : [action('Components and styles','assets')],action('Manage libraries…','libraries'),
       action('Publish on this Mac…','library-publish'),
       ...design ? [] : [divider,action('Template style library…','style-library')]
    ]},
    {role:'windowMenu'},
    {label:'Help', submenu:[action('Stage guide','guide'),action('Keyboard shortcuts','shortcuts'), action('Open example deck','example')]}
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(localize(layout)))
}
module.exports = {installMenu,syncThemeMenu}
