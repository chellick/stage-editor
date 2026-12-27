import {messageStores,locale} from '@open-pencil/vue/i18n'
import inspectorCode from './inspector.js?raw'
import inspectorUI from './inspector.html?raw'
import type {Plugin} from './interface'
import showcase from './showcase.js?raw'

export const exampleTypes=['ribbon','interface','inspector','showcase','cleanup','blank'] as const
export type Example=typeof exampleTypes[number]

const ribbon=`// Add an editable chapter marker on the current slide.
const slide = stage.currentSlide
const font = { family: 'Inter', style: 'Bold' }
await figma.loadFontAsync(font)
const page = figma.getSlideGrid().flat().indexOf(slide) + 1

const shape = figma.createRectangle()
shape.name = 'Background'
shape.resize(332, 74)
shape.cornerRadius = 37
shape.fills = [figma.util.solidPaint('#FF5C16')]
slide.appendChild(shape)
shape.x = 80
shape.y = 80

const label = figma.createText()
label.fontName = font
label.fontSize = 26
label.characters = 'CHAPTER    /    ' + String(page).padStart(2, '0')
label.fills = [figma.util.solidPaint('#FFFFFF')]
slide.appendChild(label)
label.x = shape.x + (shape.width - label.width) / 2
label.y = shape.y + (shape.height - label.height) / 2

const marker = figma.group([shape, label], slide)
marker.name = 'Chapter marker'
figma.currentPage.selection = [marker]
figma.closePlugin('Chapter marker created')`

const cleanup=`// Replace a word across slides. Change these two values.
const from = 'Title'
const to = 'Introduction'
let count = 0

for (const slide of figma.getSlideGrid().flat()) {
  const texts = slide.findAll(node => node.type === 'TEXT' &&
    !node.locked && node.characters.includes(from))

  for (const text of texts) {
    const fonts = text.getRangeAllFontNames(0, text.characters.length)
    await Promise.all(fonts.map(name => figma.loadFontAsync(name)))
    text.characters = text.characters.split(from).join(to)
    count++
  }
}
figma.closePlugin('Changed layers · ' + count)`

const mixer=`// The panel can send messages to the script and read its replies.
figma.showUI(__html__, { width: 332, height: 184 })
figma.ui.onmessage = async message => {
  if (message.type === 'read') {
    const color = await figma.clientStorage.getAsync('last-color')
    if (color) figma.ui.postMessage({ color })
    return
  }
  if (message.type !== 'apply') return
  const selected = figma.currentPage.selection.filter(n => 'fills' in n)
  const targets = selected.length ? selected : [stage.currentSlide]
  const paint = figma.util.solidPaint(message.color)
  for (const target of targets) target.fills = [paint]
  await figma.clientStorage.setAsync('last-color', message.color)
  figma.closePlugin('Updated · ' + targets.length)
}`
const html=`<!doctype html>
<meta charset="UTF-8">
<style>
body { margin: 18px; font: 13px system-ui; color: #242424 }
input,button { width: 100%; height: 40px; margin-top: 16px }
button { border: none; background: #222; color: white; border-radius: 9px }
</style>
<label>Color for selection or slide
  <input id="color" type="color" value="#6644f0">
</label>
<button id="apply">Apply</button>
<script>
const picker = document.getElementById('color')
const send = data => parent.postMessage({pluginMessage: data}, '*')
onmessage = e => { if (e.data.pluginMessage?.color) picker.value = e.data.pluginMessage.color }
document.getElementById('apply').onclick = () => send({ type:'apply', color:picker.value })
send({ type:'read' })
</script>`

export function example(kind:Example):Plugin {
  const labels=messageStores.plugins.get()
  if(kind==='showcase'){
    const ru=locale.get()==='ru'
    return {id:crypto.randomUUID(),name:labels.showcase,code:showcase,html:'',parameters:[
      {key:'clip',name:ru?'Выберите видео':'Choose a video',stageType:'video'},
      {key:'layout',name:ru?'Расположение':'Layout'},
      {key:'caption',name:ru?'Текст подписи':'Caption',allowFreeform:true}
    ]}
  }
  const code={ribbon,inspector:inspectorCode,interface:mixer,cleanup,blank:'figma.closePlugin("Hello, Stage")'}
  return {id:crypto.randomUUID(),name:kind==='blank'?labels.untitled:labels[kind],code:code[kind],html:kind==='inspector'?inspectorUI:kind==='interface'?html:''}
}
