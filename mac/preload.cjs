'use strict'
const {contextBridge, ipcRenderer} = require('electron')
if (process.isMainFrame && location.protocol === 'stage:' && location.host === 'app' && location.pathname === '/') {
  // A small, explicit surface: no path access, channel selection, shell or Node objects.
  const subscribe = (name, fn) => {
    const listener = (_, value) => fn(value)
    ipcRenderer.on(name, listener)
    return () => ipcRenderer.off(name, listener)
  }
  contextBridge.exposeInMainWorld('stageHost', {
    appearance: mode=>ipcRenderer.send('stage:appearance',mode),
    dockCurrent:()=>ipcRenderer.invoke('stage:dock-current'),
    dockSet:name=>ipcRenderer.invoke('stage:dock-set',name),
    mcpStatus:()=>ipcRenderer.invoke('stage:mcp-status'),
    mcpEnable:value=>ipcRenderer.invoke('stage:mcp-enable',value),
    onMCPRequest:fn=>subscribe('stage:mcp-request',fn),
    mcpResult:(id,result)=>ipcRenderer.invoke('stage:mcp-result',id,result),
    spelling:req=>ipcRenderer.invoke('stage:spelling',req),
    stopSpelling:()=>ipcRenderer.invoke('stage:spelling-stop'),
    visionRun:req=>ipcRenderer.invoke('stage:vision',req),
    visionStop:id=>ipcRenderer.invoke('stage:vision-stop',id),
    gptStatus:()=>ipcRenderer.invoke('stage:gpt-status'),
    codexModels:()=>ipcRenderer.invoke('stage:codex-models'),
    codexRun:req=>ipcRenderer.invoke('stage:codex-run',req),
    gptSend:req=>ipcRenderer.invoke('stage:gpt-send',req),
    gptStop:id=>ipcRenderer.invoke('stage:gpt-stop',id),
    assistantInstalled:()=>ipcRenderer.invoke('stage:assistant-installed'),
    assistantRun:req=>ipcRenderer.invoke('stage:assistant-run',req),
    assistantStop:id=>ipcRenderer.invoke('stage:assistant-stop',id),
    onAssistant:fn=>subscribe('stage:assistant-progress',fn),
    onEditEvent: fn => subscribe('stage:edit-event',fn),
    editNetworks: () => ipcRenderer.invoke('stage:edit-networks'),
    editOpen: (role,value) => ipcRenderer.invoke('stage:edit-open',role,value),
    editResume: id => ipcRenderer.invoke('stage:edit-resume',id),
    editData: (id,name,data,peer,offset,total) => ipcRenderer.invoke('stage:edit-data',id,name,data,peer,offset,total),
    editRead: (id,file) => ipcRenderer.invoke('stage:edit-read',id,file),
    editStop: id => ipcRenderer.invoke('stage:edit-stop',id),
    onAudience: fn => subscribe('stage:audience', fn),
    audienceNetworks: () => ipcRenderer.invoke('stage:audience-networks'),
    audienceStart: address => ipcRenderer.invoke('stage:audience-start',address),
    audienceFrame: (id,view,image) => ipcRenderer.invoke('stage:audience-frame',id,view,image),
    audiencePulse: id => ipcRenderer.invoke('stage:audience-pulse',id),
    audienceStop: id => ipcRenderer.invoke('stage:audience-stop',id),
    onCommand: fn => subscribe('stage:command', fn),
    onFile: fn => subscribe('stage:file', fn),
    onExit: fn => subscribe('stage:exit', fn),
    onFullscreen: fn => subscribe('stage:fullscreen', fn),
    confirmLink: url => ipcRenderer.invoke('stage:link',url),
    menus: (locale,groups,design)=>ipcRenderer.send('stage:menus',locale,groups,design),
    ready: () => ipcRenderer.send('stage:ready'),
    approveExit: ok => ipcRenderer.send('stage:approve-exit', ok === true),
    openFiles: () => ipcRenderer.invoke('stage:open'),
    recent: () => ipcRenderer.invoke('stage:recent'),
    recentAction:(id,action)=>ipcRenderer.invoke('stage:recent-action',id,action),
    openRecent: id => ipcRenderer.invoke('stage:open-recent',id),
    choose: opts => ipcRenderer.invoke('stage:choose',opts),
    begin: id => ipcRenderer.invoke('stage:begin',id),
    chunk: (id, data) => ipcRenderer.invoke('stage:chunk',id,data),
    end: (id, commit) => ipcRenderer.invoke('stage:end',id,commit === true),
    fileInfo: id => ipcRenderer.invoke('stage:info',id),
    readNext: id => ipcRenderer.invoke('stage:read-next',id),
    readCancel: id => ipcRenderer.invoke('stage:read-cancel',id),
    fileBytes: id => ipcRenderer.invoke('stage:read',id)
  })
}
