import fs from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)))
process.chdir(root)
const release=path.join(root,'release')
const app=path.join(release,'Stage.app/Contents')
const require=createRequire(path.join(root,'engine/package.json'))
const {unzipSync}=require('fflate')
const checked=[]
function record(name){checked.push(name);console.log('PASS',name)}
async function read(p){const data=await fs.readFile(p);assert(data.byteLength>0,p);return data}
async function required(p){const stat=await fs.stat(p);assert(stat.size>0,p);return stat}
execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',path.dirname(app)])
const packagedVersion=execFileSync('/usr/bin/plutil',['-extract','CFBundleShortVersionString','raw',path.join(app,'Info.plist')],{encoding:'utf8'}).trim()
assert.equal(packagedVersion,JSON.parse(await read('mac/package.json')).version)
assert.equal(execFileSync('/usr/bin/lipo',['-archs',path.join(app,'MacOS/Stage')],{encoding:'utf8'}).trim(),'arm64')
for(const helper of ['StageSpelling','StageVision'])await required(path.join(app,'Helpers',helper))
await required(path.join(app,'Resources/app.asar'))
record('Apple Silicon executable, signature and native helpers')
// Compare the packaged editor with the exact production build on disk.
const {extractFile}=createRequire(path.join(root,'mac/package.json'))('@electron/asar')
const asar=path.join(app,'Resources/app.asar')
let compared=0
await compare('mac/mcp/tools.cjs','mcp/tools.cjs')
await required('release/Stage-MCP.cjs')
await required('release/Stage-MCP-LICENSES.txt')
async function compare(source,entry){
  const contents=await fs.readFile(source)
  assert(contents.equals(extractFile(asar,entry)),entry+' differs from '+source)
  compared++
}
for(const name of (await fs.readdir('mac')).filter(n=>n.endsWith('.cjs')))await compare('mac/'+name,name)
for(const [folder,prefix] of [['mac/audience','audience'],['mac/editing','editing'],['engine/dist','site']]){
  for(const item of await fs.readdir(folder,{recursive:true,withFileTypes:true})){
    if(!item.isFile())continue
    const source=path.join(item.parentPath,item.name)
    await compare(source,path.posix.join(prefix,path.relative(folder,source)))
  }
}
record(compared+' packaged files identical to the local build')
const withModel=process.env.STAGE_NO_MODEL==='0'
if(withModel){
  await required(path.join(app,'Helpers/StageAssistant'))
  assert.equal((await required(path.join(app,'Resources/Models/Qwen3.5-4B-Q4_K_M.gguf'))).size,2740937888)
  for(const name of ['LICENSE-llama.cpp.txt','LICENSE-Qwen.txt'])await required(path.join(app,'Resources/Models',name))
}else{
  for(const entry of ['Helpers/StageAssistant','Resources/Models']){
    await assert.rejects(fs.stat(path.join(app,entry)),{code:'ENOENT'})
  }
}
if(!process.argv.includes('--light')){
  const families=JSON.parse(await read(path.join(app,'Resources/Fonts/catalog.json')))
  assert.equal(families.length,1999)
  assert((await required(path.join(app,'Resources/Fonts/type.bin'))).size>1e9)
  await required(path.join(app,'Resources/Fonts/Font licenses.txt'))
  record(withModel?'Local model and extended fonts with licenses':'Codex build without local weights, extended fonts and licenses')
}
const pluginDir=path.join(release,'Plugins')
const zipFiles=(await fs.readdir(pluginDir,{recursive:true})).filter(n=>n.endsWith('.zip'))
assert.equal(zipFiles.length,24)
for(const name of zipFiles){
 const archive=unzipSync(await read(path.join(pluginDir,name)))
 const manifest=JSON.parse(Buffer.from(archive['manifest.json']).toString())
 assert(archive[manifest.main]?.byteLength>0,name)
 if(manifest.stageSource)assert(archive[manifest.stageSource]?.byteLength>0,name)
 if(name.startsWith('Figma samples/'))assert(archive['LICENSE.md']?.byteLength>0,name)
}
const kit=unzipSync(await read(path.join(release,'PluginKit.zip')))
for(const name of ['dist/plugin.zip','manifest.json','package-lock.json','src/index.ts','src/stage.d.ts','README.md','PageMeter.ts'])assert(kit['PluginKit/'+name]?.byteLength>0,name)
record('24 plugin packages and TypeScript starter')
const texSource=await fs.readFile('engine/public/tex/worker.js','utf8')
const texHtml=await fs.readFile('release/TeX.html','utf8')
assert(texHtml.includes(JSON.stringify(texSource).replaceAll('<','\\u003c')))
assert(texHtml.includes('SIL OPEN FONT LICENSE'))
await required('engine/public/licenses/mathjax.txt')
record('Standalone TeX editor and embedded local renderer')
assert((await read(path.join(release,'Orbit.deck'))).equals(await read('engine/public/Orbit.deck')))
for(const ext of ['html','pdf','mp4','pptx'])await required(path.join(release,'Orbit/Orbit.'+ext))
record('Orbit deck and four exported copies')
assert((await read('release/Editions.deck')).equals(await read('sample/Editions.deck')))
assert((await read('release/Collections.deck')).equals(await read('sample/Collections.deck')))
for (const file of ['Form.fig','Form.html','Switch.fig','Switch.html'])assert((await read('release/Design/'+file)).equals(await read('sample/Design/'+file)))
assert((await read('release/Template-Credits.txt')).equals(await read('engine/public/licenses/editions.txt')))
const photos=(await fs.readdir('engine/public/editions')).filter(f=>!f.endsWith('-small.jpg')&&f.endsWith('.jpg'))
assert(photos.length>0)
for(const name of photos)await required('engine/public/editions/'+name.replace('.jpg','-small.jpg'))
record('Editions and Collections decks, '+photos.length+' embedded gallery assets, thumbnails and credits')
for(const name of (await fs.readdir(release)).filter(k=>k.endsWith('.md'))){
 const md=await fs.readFile(path.join(release,name),'utf8')
 for(const match of md.matchAll(/\]\((?!https?:)([^)]+)\)/g)){
   const [filename,fragment]=match[1].split('#')
   const target=path.resolve(release,decodeURIComponent(filename||name))
   assert(target.startsWith(release+path.sep),target)
   await fs.access(target)
   if(fragment&&target.endsWith('.md')){
     const headings=[...(await fs.readFile(target,'utf8')).matchAll(/^#{1,6}\s+(.+)$/gm)]
     assert(headings.some(([,title])=>title.trim().toLowerCase().replace(/\s+/g,'-')===decodeURIComponent(fragment)),match[1])
   }
 }
}
record('Local documentation links')
const tar=path.join(release,'Stage-source.tar.gz')
const entries=execFileSync('/usr/bin/tar',['-tzf',tar],{encoding:'utf8',maxBuffer:24e6}).trim().split('\n')
const included=new Set(entries)
assert.equal(entries.length,included.size)
for(const file of ['scripts/build.sh','scripts/portable.sh','scripts/verify-release.mjs','mac/main.cjs','mac/assistant.cjs','mac/tests/sample-export.cjs','engine/src/components/slides/SlidesWorkspace.vue','engine/public/plugin-compiler/worker.js','engine/bun.lock','PARITY.md'])assert(included.has(file),file)
for(const file of entries)assert(!/^(?:\/|.*(?:^|\/)(?:\.\.|node_modules|\.git|\.env|\.work|scratch|Stage\.app|\.aws)(?:\/|$))/u.test(file),file)
for(const file of ['mac/assistant.cjs','mac/tests/assistant.cjs','engine/src/components/slides/plugins/PluginPanel.vue','engine/src/app/editor/slides/plugins/panel-style.ts',
  'mac/tests/canvas-theme.cjs','mac/tests/grid-camera.cjs','engine/src/components/slides/SlidesWorkspace.vue',
  'mac/tests/floating-toolbar.cjs','engine/src/components/slides/SlidesWorkspaceFile.vue',
  'mac/tests/remove-layout.cjs','engine/src/app/editor/slides/commands/auto-layout.ts',
  'sample/Design/Form.fig','sample/Design/Form.html','sample/Design/Switch.fig','sample/Design/Switch.html','mac/tests/design.cjs','engine/src/components/stage/design/FlowWires.vue','engine/src/components/stage/design/PrototypePanel.vue',
  'engine/src/app/editor/design/screens.ts','engine/src/app/editor/design/preview.ts','engine/src/app/editor/design/flow.ts',
  'engine/src/assets/design-phone.svg','engine/src/assets/design-site.svg',
  'mac/mcp.cjs','mac/mcp/server.cjs','mac/mcp/tools.cjs','mac/dock.cjs','mac/tests/dock.cjs','mac/tests/mcp.cjs','mac/tests/codex-stage.cjs',
  'mac/tests/interaction.cjs','mac/tests/typing.cjs','engine/src/app/editor/slides/prototype/smart.ts','engine/src/app/editor/slides/prototype/runtime.js',
  'engine/packages/scene-graph/src/slides/prototype/flow.ts','engine/packages/core/src/text/resolver/coverage.ts','engine/packages/vue/src/canvas/text-edit/editing.ts',
  'mac/tests/font-picker.cjs','engine/src/app/stage/mcp.ts','engine/src/components/font-picker/SlideFontPicker.vue',
  'mac/tests/font-csp.cjs','engine/packages/core/src/text/font/woff2.ts','engine/packages/core/src/io/chart.ts',
  'engine/src/components/slides/data/DataDialog.vue','engine/src/components/slides/data/DataPreview.vue',
  'engine/src/components/slides/SlidesWorkspaceTools.vue','engine/src/components/slides/templates/SlidePreview.vue',
  ...['lab','noir','ledger','echo','rush','court','compose'].map(name=>'engine/src/app/editor/slides/templates/editions/'+name+'.ts'),
  'mac/tests/font-face.cjs','engine/src/components/slides/inspector/SlideText.vue',
  'engine/src/components/properties/TypographySection.vue','engine/src/components/ui/select/AppSelect.vue',
  'engine/packages/core/src/editor/text/selection-style.ts','engine/src/app/editor/slides/themes/index.ts',
  'engine/packages/vue/src/controls/typography/actions.ts','engine/packages/vue/src/controls/typography/preview.ts',
  'engine/packages/vue/src/controls/typography/index.ts','engine/packages/vue/src/primitives/TypographyControls/TypographyControlsRoot.vue',
  'engine/packages/vue/tests/controls/typography/face-preview.test.ts',
  'mac/gpt.cjs','mac/tests/gpt.cjs','mac/tests/basics.cjs','engine/src/components/slides/outline/GPTPanel.vue',
  'mac/codex.cjs','mac/tests/codex-profile.cjs','mac/tests/codex-cli.cjs','mac/tests/codex-design.cjs',
  'engine/src/app/ai/models/native-codex.ts','engine/src/app/ai/providers/stage-codex.ts','engine/src/app/stage/codex.ts',
  'engine/src/components/settings/models/CodexModel.vue','engine/src/components/slides/SlidesShareDialog.vue',
  'engine/src/app/editor/slides/templates/editions/index.ts','engine/src/app/editor/slides/templates/editions/photographs.ts',
  'engine/src/app/editor/slides/templates/essentials.ts','mac/tests/editions.cjs','engine/src/components/slides/SlidesPanelTemplates.vue',
  'mac/build.mjs','mac/tests/video-rate.cjs','engine/src/components/slides/media/useClipPlayer.ts',
  'mac/tests/tex.cjs','mac/tests/tex-viewer.cjs','scripts/tex-worker.js','scripts/tex-glyphs.py','scripts/tex-assets.mjs',
  'scripts/tex-studio.html','scripts/tex-studio.mjs','release/TeX.html','engine/public/tex/worker.js',
  'engine/src/app/editor/slides/graphics/tex-library.ts','engine/src/app/editor/slides/graphics/art.ts',
  'engine/src/app/editor/slides/graphics/tools.ts','engine/src/app/editor/slides/graphics/place.ts',
  'engine/src/components/slides/graphics/ArtDialog.vue','engine/src/components/slides/graphics/TexEditor.vue',
  'engine/src/components/slides/SlidesActions.vue','engine/src/components/slides/plugins/SlidesPlugins.vue',
  'engine/src/components/slides/SlideInspector.vue','engine/packages/vue/src/i18n/locales/ru/graphics.json',
  'engine/packages/vue/src/i18n/messages/graphics.ts',
  'mac/tests/live-geometry.cjs','mac/tests/sample-viewer.cjs','engine/packages/core/src/present/index.ts',
  'engine/src/app/editor/slides/live/index.ts','engine/src/app/editor/slides/live/presentation.ts',
  'engine/src/components/slides/live/SlidesLiveOverlay.vue','engine/src/components/slides/live/SlidesLivePlayer.vue',
  'engine/src/components/slides/present/PresentView.vue','engine/src/app/editor/slides/offline/player.css',
  'engine/src/app/editor/slides/offline/capture.ts','engine/src/app/editor/slides/offline/player.js','engine/src/app/editor/slides/offline/schema.ts',
  'engine/src/app/editor/slides/templates/designs.ts','engine/src/app/editor/slides/themes/presets.ts',
  'engine/packages/core/src/editor/slides/index.ts','engine/packages/core/src/editor/viewport/actions.ts',
  'engine/packages/core/tests/editor/slides.test.ts',
  'engine/packages/core/src/canvas/page/background.ts','engine/packages/core/tests/canvas/page/slides-theme.test.ts','engine/packages/theme/src/tokens.css']){
 const archived=execFileSync('/usr/bin/tar',['-xOzf',tar,file],{maxBuffer:8e6})
 assert(archived.equals(await read(file)),file)
}
record('Source archive and latest changes')
console.log('Checked',checked.length,'groups and',entries.length,'source entries')
