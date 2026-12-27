/** Local Stage extensions to @figma/plugin-typings. This is the complete Stage
 * namespace. The figma namespace is the documented subset in PLUGINS.md. */
interface StageBox { x?: number; y?: number; width?: number; height?: number }
interface StageMedia {
  readonly id: string
  readonly name: string
  readonly kind: 'video'|'audio'|'image'
  readonly width: number
  readonly height: number
  readonly duration: number
  readonly hash?: string
  readonly mime?: string
}
interface StagePlayback {
  autoplay: boolean
  controls: boolean
  loop: boolean
  muted: boolean
  rate: number
  volume: number
  start: number
  end: number
}
interface StageMotion {
  style: 'FADE'|'ZOOM'|'SPIN'|'SLIDE_FROM_LEFT'|'SLIDE_FROM_RIGHT'|'SLIDE_FROM_TOP'|'SLIDE_FROM_BOTTOM'
  phase: 'IN'|'OUT'
  trigger: 'ON_CLICK'|'AFTER_PREVIOUS'|'WITH_PREVIOUS'
  order: number
  duration: number
  delay: number
}
interface StageChart {
  kind?: 'column'|'bar'|'area'|'line'|'pie'|'donut'
  title?: string
  labels: string[]
  series: {name:string;color:string;values:number[]}[]
}
interface StageCellStyle {
  rowSpan?: number
  colSpan?: number
  fill?: string
  ink?: string
  bold?: boolean
  font?: string
  size?: number
  align?: 'left'|'center'|'right'
}
interface StageTable {
  rows: string[][]
  header?: boolean
  banded?: boolean
  color?: string
  lines?: 'all'|'rows'|'none'
  align?: 'auto'|'left'|'center'|'right'
  fontSize?: number
  widths?: number[]
  heights?: number[]
  cells?: Record<string,StageCellStyle>
}
interface StageInteraction {
  kind:'poll'|'stamps'|'alignment'|'prototype'
  question:string
  choices:string[]
  visible?:boolean
}
interface StageTheme {
  id:string
  name:string
  collection?:string
  styles:{id:string;name:string;family:string;size:number;weight:number;italic:boolean;line:number;tracking:number;autoLine?:boolean;ref?:string}[]
  paints:{id:string;name:string;hex:string;alpha?:number;ref?:string}[]
}
type StageDirection='LEFT'|'RIGHT'|'TOP'|'BOTTOM'
type StageSlideEffect='NONE'|'DISSOLVE'|'SMART_ANIMATE'|`${'SLIDE_FROM'|'PUSH_FROM'|'MOVE_FROM'|'SLIDE_OUT_TO'|'MOVE_OUT_TO'}_${StageDirection}`
interface StageTransition {
  style:StageSlideEffect
  duration:number
  timing:{type:'ON_CLICK'}|{type:'AFTER_DELAY';delay:number}
}
interface StageAPI {
  readonly version:string
  readonly locale:string
  readonly isQuerying:boolean
  readonly currentSlide:SlideNode|null
  getSelectedSlides(): SlideNode[]
  setCurrentSlide(slide:SlideNode):void
  getNotes(slide:SlideNode):string
  setNotes(slide:SlideNode,text:string):void
  getThemeNames():string[]
  getTheme(slide:SlideNode):StageTheme
  setTheme(slide:SlideNode,id:string):Promise<StageTheme>
  setTransition(slide:SlideNode,settings:{style:StageSlideEffect;duration?:number;delay?:number|null}|null):StageTransition|undefined
  getTransition(slide:SlideNode):StageTransition|null
  animate(layer:SceneNode,settings:Partial<StageMotion>|null):StageMotion|undefined
  getAnimation(layer:SceneNode):StageMotion|null
  setLink(layer:SceneNode,destination:SceneNode|string|null):HyperlinkTarget|null
  getLink(layer:SceneNode):HyperlinkTarget|null
  getMediaInputs():StageMedia[]
  placeMedia(media:StageMedia|string,box?:StageBox,slide?:SlideNode):RectangleNode
  setMedia<T extends SceneNode>(layer:T,media:StageMedia|string):T
  getPlayback(layer:SceneNode):StagePlayback&{duration:number;kind:'audio'|'video';mime:string;hash:string}|null
  getMediaAppearance(layer:SceneNode):StageAppearance|null
  setMediaAppearance(layer:SceneNode,settings:Partial<StageAppearance>|null):StageAppearance|null
  setPlayback(layer:SceneNode,settings:Partial<StagePlayback>):StagePlayback
  createChart(data:StageChart,box?:StageBox,slide?:SlideNode):FrameNode
  createTable(data:StageTable,box?:StageBox,slide?:SlideNode):FrameNode
  getData(layer:SceneNode):{type:'table';values:StageTable}|{type:'chart';values:StageChart}|null
  setData(layer:SceneNode,changes:Partial<StageTable>|Partial<StageChart>):FrameNode
  createInteraction(data:StageInteraction,box?:StageBox,slide?:SlideNode):FrameNode
  getInteraction(layer:SceneNode):StageInteraction|null
}
declare const stage:StageAPI

interface StageAppearance { blur:number; overlay:{r:number;g:number;b:number;a:number} }
