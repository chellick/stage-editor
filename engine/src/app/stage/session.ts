import { createEventHook } from '@vueuse/core'
import { onScopeDispose, ref, watch } from 'vue'

import { slideRows } from '@open-pencil/scene-graph/slides'
import { errorMessage, isAbortError } from '@open-pencil/std/errors'
import { messageStores, locale } from '@open-pencil/vue/i18n'

import { confirmAppExit } from '@/app/document/close/exit'
import { createPlaceMenuActions } from '@/app/document/io/place'
import { openFindFromMenu } from '@/app/editor/find/open'
import { openPresenterWindow } from '@/app/editor/present/window'
import { openSettingsDialog } from '@/app/settings/dialog'
import { APP_THEMES } from '@/app/settings/theme'
import { openBrowserFileFromURL, openDesignFile, openFileDialog } from '@/app/shell/menu/files'
import { createSaveMenuActions } from '@/app/shell/menu/save-actions'
import { getAppTheme, setAppTheme } from '@/app/shell/theme'
import { toast } from '@/app/shell/ui'
import { stageHost, toBrowserFile } from '@/app/stage/host'
import { activeTab, closeTab, createDocumentTab, getActiveStore, showsDocument } from '@/app/tabs'

/** In-process commands act on the tab in front only. Kept-alive workspaces check the tab ID. */
const commands = createEventHook<{ tab: string; command: string }>()
export const onStageCommand = commands.on
export const macFullscreen = ref(false)
export const guideVisible = ref(false)

// A native menu accelerator can be consumed before it reaches a text editor.
const focusedCommands=new Set<(command:string)=>boolean>()
export function ownStageCommands(handler:(command:string)=>boolean){
  focusedCommands.add(handler)
  onScopeDispose(()=>focusedCommands.delete(handler))
}
export function stageError(error:unknown) {
  if (!isAbortError(error)) toast.error(errorMessage(error))
}
export async function openExampleDeck() {
  const store = await openBrowserFileFromURL(new URL('/Orbit.deck',window.location.href))
  const first = slideRows(store.graph,store.state.currentPageId).flat().at(0)
  if (first) store.focusSlide(first.id)
}
export async function openLocalRecent(id: string) {
  if (!stageHost) return
  try {
    await openDesignFile(await toBrowserFile(await stageHost.openRecent(id)))
  } catch (error) { stageError(error) }
}
export async function stageAction(command:string) {
  try {
    const appearance = APP_THEMES.find(mode => command === 'theme-' + mode)
    if (appearance) {
      setAppTheme(appearance)
      return
    }
    for(const handler of [...focusedCommands].reverse())if(handler(command))return
    if(command==='guide'&&stageHost){
      if(!activeTab.value?.store.state.presentation)guideVisible.value=true
      return
    }
    if(command==='edit-join'||command==='edit-host'){
      const {showEditors}=await import('./editing')
      showEditors(command==='edit-join'?'join':'host')
      return
    }
    if (command === 'open') return await openFileDialog()
    if(['gpt','assistant','writer','outline','import-pdf'].includes(command)&&(!showsDocument()||activeTab.value?.store.state.documentKind!=='slides')){
      createDocumentTab('slides')
      const target=activeTab.value?.id
      for(let elapsed=0;elapsed<3000&&target===activeTab.value?.id;elapsed+=25){
        await new Promise(resolve=>setTimeout(resolve,25))
        if(document.querySelector('[data-test-id="deck-tools"]'))break
      }
      if(target!==activeTab.value?.id)return
    }
    if (command === 'example') return await openExampleDeck()
    if (command === 'new-design') {createDocumentTab('design');return}
    if (command === 'new') {createDocumentTab('slides');return}
    if (command === 'settings') return openSettingsDialog()
    if (command === 'fonts') return openSettingsDialog('fonts')
    // Presenter notes commit on blur. A native menu shortcut otherwise exports the old draft.
    if(document.activeElement instanceof HTMLElement&&document.activeElement.dataset.testId==='slide-notes-field'){
      document.activeElement.blur()
    }
    const tab = activeTab.value
    if (!tab) return
    if (command === 'close') {
      if (!tab.store.state.presentation) await closeTab(tab.id)
      else tab.store.stopPresenting()
      return
    }
    if (!showsDocument()) return
    const store = getActiveStore()
    const { state,graph } = store
    const currentSlide = () => state.focusedSlideId ?? [...state.selectedIds].find(id => graph.getNode(id)?.type === 'SLIDE') ?? null
    switch (command) {
      case 'libraries': case 'library-publish': case 'library-browse': {
        const {openLibraryManager}=await import('@/app/libraries/manager')
        const {openLibraryBrowser,openPublishLibraryDialog}=await import('@/app/libraries')
        if(tab.id!==activeTab.value?.id||state.presentation)return
        if(command==='libraries')openLibraryManager()
        else if(command==='library-publish')openPublishLibraryDialog()
        else openLibraryBrowser()
        break
      }
      case 'save': case 'save-as': createSaveMenuActions()[command]();break
      case 'undo': store.undoAction();break
      case 'redo': store.redoAction();break
      case 'find': openFindFromMenu(store);break
      case 'fit': store.zoomToFit();break
      case 'zoom-in': case 'zoom-out': store.applyZoom(command==='zoom-in'?-100:100,window.innerWidth/2,window.innerHeight/2);break
      case 'add': if (state.documentKind === 'slides') store.addSlide();break
      case 'image': case 'media': createPlaceMenuActions().place();break
      case 'rehearse': {
        if (state.documentKind === 'slides'&&!state.presentation){
          const {startRehearsal}=await import('@/app/editor/slides/rehearsal')
          if(tab.id===activeTab.value?.id)startRehearsal(store)
        }
        break
      }
      case 'movie': {
        const {openMovieExport}=await import('@/app/editor/slides/movie')
        openMovieExport(store)
        break
      }
      case 'offline': case 'offline-notes': {
        const {exportOfflinePresentation}=await import('@/app/editor/slides/offline')
        await exportOfflinePresentation(store,{includeNotes:command==='offline-notes'})
        break
      }
      case 'pdf': case 'pptx':
        await store.exportTarget({scope:'page',pageId:state.currentPageId},command)
        break
      case 'png': {
        const slides = slideRows(graph,state.currentPageId).flat()
        if (slides.length) await store.exportTargets(slides.map(slide=>({
          target:{scope:'node',nodeId:slide.id},formatId:'png',options:{scale:1}
        })))
        else await store.exportSelection(1,'png')
        break
      }
      case 'notes': case 'present': case 'present-all': {
        if (state.documentKind === 'design') {
          await commands.trigger({tab:tab.id,command:'preview-design'})
          return
        }
        if (state.presentation || state.documentKind !== 'slides') return
        if (!store.present(command==='present-all'?null:currentSlide())) return
        const show=store.state.presentation
        if (command==='notes' && show) openPresenterWindow(show.id,messageStores.slides.get().presenterView)
        break
      }
      default: await commands.trigger({tab:tab.id,command})
    }
  } catch (error) { stageError(error) }
}

export function startStageSession() {
  const host=stageHost
  if (!host) return
  function standardMenu(){
    const tab=activeTab.value
    if(!tab||tab.kind!=='document'||tab.store.state.documentKind!=='slides'||tab.store.state.presentation)
      host?.menus(locale.get(),[],tab?.kind==='document'&&tab.store.state.documentKind==='design')
  }
  const stop = [
    watch(getAppTheme, mode => host.appearance(mode), { immediate: true }),
    locale.subscribe(standardMenu),
    watch(()=>[activeTab.value,activeTab.value?.store.state.documentKind,!!activeTab.value?.store.state.presentation],standardMenu),
    host.onFile(file=>{void toBrowserFile(file).then(file=>openDesignFile(file)).catch(stageError)}),
    host.onCommand(command=>{void stageAction(command)}),
    host.onMCPRequest(request=>{
      void import('./mcp').then(module=>module.handleStageRequest(host,request))
        .catch(()=>host.mcpResult(request.id,{error:'Stage is unavailable.'}))
    }),
    host.onFullscreen(full=>{macFullscreen.value=full}),
    host.onExit(async ()=>{
      try { host.approveExit(await confirmAppExit()) }
      catch (error) {host.approveExit(false);stageError(error)}
    })
  ]
  host.ready()
  return () => {for (const release of stop) release()}
}
