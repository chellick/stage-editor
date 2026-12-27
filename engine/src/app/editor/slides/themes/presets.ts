import * as v from 'valibot'
import type { MessagesOf } from '@open-pencil/vue/i18n'

const key=v.pipe(v.string(),v.maxLength(160))
const number=(min:number,max:number)=>v.pipe(v.number(),v.minValue(min),v.maxValue(max))
const paint=v.object({id:key,name:key,alpha:v.optional(number(0,1)),hex:v.pipe(v.string(),v.regex(/^#[0-9a-f]{6}$/i)),ref:v.optional(key)})
const text=v.object({
  id:key,name:key,family:key,size:number(1,2048),weight:number(1,1000),italic:v.boolean(),
  line:number(25,600),autoLine:v.optional(v.boolean()),tracking:number(-100,300),ref:v.optional(key)
})
export const templateStyle=v.object({
  id:key,name:key,collection:v.optional(key),
  library:v.optional(v.pipe(v.string(),v.uuid())),revision:v.optional(v.pipe(v.number(),v.safeInteger(),v.minValue(1))),
  paints:v.pipe(v.array(paint),v.minLength(4),v.maxLength(96)),
  styles:v.pipe(v.array(text),v.minLength(1),v.maxLength(96))
})
export type DeckTheme=v.InferOutput<typeof templateStyle>
export type TextPreset=v.InferOutput<typeof text>
export type ColorPreset=v.InferOutput<typeof paint>
export function hex(value:string){
  let raw=value.trim().replace(/^#/,'').toUpperCase()
  if(raw.length===3)raw=raw.split('').map(c=>c+c).join('')
  return /^[\dA-F]{6}$/.test(raw)?'#'+raw:null
}

const paintNames=[
  ['ink','Black','#000000'],['paper','White','#FFFFFF'],['mist','Color 3','#F5F5F5'],['muted','Grey','#737373'],
  ['pink','Pink','#E8579B'],['rose','Pale Pink','#FFD8EB'],['red','Red','#EE4237'],['blush','Pale Red','#FBD4D4'],
  ['flame','Persimmon','#F5602B'],['peach','Pale Persimmon','#FFD5BF'],['orange','Orange','#FF9900'],
  ['yellow','Yellow','#FFCE29'],['cream','Pale Yellow','#FFF1BD'],['green','Green','#1BA95B'],['lime','Pale Green','#DBF4BD'],
  ['teal','Teal','#039D9C'],['mint','Pale Teal','#CBF3EE'],['blue','Blue','#2385EB'],['ice','Pale Blue','#CDE6FD'],
  ['accent','Violet','#7054E8'],['subtle','Pale Violet','#E5DFFF'],['purple','Purple','#9957E6'],['lilac','Pale Purple','#EDD9FF']
]
// The light gallery's colors, in swatch order. Color 3 is translucent black.
const lightPaints=['000000','FFFFFF','000000','CFCFCF','F316B0','AB5998','E03E1A','D4583B','F65009','D4693B','DE7D02','F3C11B','AD7F00','198F51','678E79','0887A0','518394','0C8CE9','667799','3D38F5','6A699B','8A38F5','7F699B']
const textStyles:Array<[string,string,number,number,number,number]>=[
  ['title','Title',96,700,120,-2],['h1','Header 1',60,700,120,-2.2],
  ['h2','Header 2',48,700,120,-2],['h3','Header 3',36,700,132,-2],
  ['body','Body 1',36,400,140,-1],['body2','Body 2',30,400,136,-1],
  ['body3','Body 3',24,400,134,-.5],['note','Note',20,400,140,0]
]
function theme(id:string,name:string,palette?:string[],display='Inter',body='Inter'):DeckTheme{
  const [ink,paper,accent,subtle,muted,mist]=palette??[]
  const overrides:Record<string,string|undefined>={ink,paper,accent,subtle,muted,mist}
  return {id,name,paints:paintNames.map(([key,label,hex],index)=>({
    id:key,name:overrides[key]?({ink:'Text',paper:'Background',accent:'Accent',subtle:'Tint',muted:'Secondary',mist:'Surface'}[key]??label):label,
    hex:id==='light'?'#'+lightPaints[index]:overrides[key]??hex, ...(id==='light'&&key==='mist'?{alpha:.5}:{})
  })),styles:textStyles.map(([key,label,size,weight,line,tracking],i)=>({
    id:key,name:label,size,weight,line,tracking,family:i<4?display:body,italic:false
  }))}
}
// The original Light preset is also the fallback for missing paints in older
// documents. Its role must not depend on the order of the gallery.
const legacyLight=theme('light','Light slides')
export const basicThemes=[
  theme('white','White',['#000000','#FFFFFF','#404040','#E5E5E5','#595959','#F2F2F2']),
  theme('black','Black',['#FFFFFF','#000000','#D6D6D6','#333333','#B5B5B5','#1C1C1C'])
]
export const themes=[
  ...basicThemes,
  legacyLight,
  theme('dark','Dark slides',['#FAFAFB','#202026','#C4B5FD','#483A77','#AEAEB8','#34343B']),
  theme('lab','Vision Lab',['#101113','#FFFFFF','#1844EB','#DAE5FF','#545C6D','#EFF2F6'],'Inter Tight'),
  theme('echo','Echo',['#F9F7F1','#121212','#FF602C','#713521','#BEB5AF','#282627'],'Inter Tight','IBM Plex Sans'),
  theme('ledger','Ledger',['#28181C','#F9F6ED','#861939','#ECD4D8','#62565B','#EAE6DB'],'Source Serif 4'),
  theme('court','Centre Court',['#FDFFE9','#064338','#DEF866','#246A54','#AAD3BB','#0C5646'],'Manrope'),
  theme('noir','Luna',['#FFFFFF','#060607','#E7E5DF','#303034','#B2B2BA','#1D1D1F'],'Cormorant Garamond'),
  theme('rush','Rush',['#0C1126','#F4F6F9','#3649F4','#CAD3FF','#535C6D','#E4E7EE'],'Inter Tight'),
  theme('forma','Forma',['#171717','#F7F7F4','#B83C20','#E1E0DA','#565750','#EDEDE9'],'Inter Tight'),
  theme('apollo','Apollo',['#F7F6F2','#090A0C','#FF9A50','#352A26','#B1B6BE','#1D2126'],'Inter Tight','IBM Plex Sans'),
  theme('fuji','Fuji',['#242732','#F8F3E8','#AC3022','#E7DCCA','#686050','#EFE7D9'],'Literata'),
  theme('gridline','Raster',['#141311','#FFFEFB','#ED3821','#FADBD5','#5F5E5B','#E7E6E3'],'Inter Tight','Inter'),
  theme('cyanotype','Cyanotype',['#142A53','#F6F7F0','#1046A1','#DAE7F5','#4B6076','#E3EDF0'],'Cormorant Garamond','Inter'),
  theme('split','Split',['#FAFAF8','#101110','#DBFC62','#3B422A','#B2B4AE','#242623'],'Inter Tight','Inter'),
  theme('contrast','High contrast',['#191B13','#E0FF55','#5533D9','#C7DD57','#47501B','#ECFF91'],'Manrope'),
  theme('atlas','Atlas',['#122533','#F2F1EB','#1D4694','#C6D9EE','#5D6870','#DBDEDA'],'Onest','Onest'),
  theme('field','Field notes',['#0C3B29','#F3F4E9','#167648','#D0EDAE','#5C6E5B','#E4E9DD'],'Lora','Manrope'),
  theme('mono','Monochrome',['#F6F4EF','#121212','#DCFF4C','#364027','#ACADA5','#303030'],'Inter Tight','Inter'),
  theme('tangerine','Tangerine',['#35251D','#FFEDDB','#EF4D17','#FFCFB1','#694535','#F4DCCA'],'Golos Text','Golos Text'),
  theme('muse','Muse',['#372024','#F6EDEA','#922A48','#EDCCD9','#80686B','#F0DFDC'],'Playfair Display','Source Sans 3'),
  theme('orbit','Orbit',['#EDF2FF','#0D1122','#A49AFE','#302F57','#A6A9C6','#1E2237'],'Manrope','Inter'),
  theme('volt','Spectrum',['#12163F','#F4F5FE','#5144EE','#D3CEFF','#626784','#E5E8FB'],'Space Grotesk','Inter'),
  theme('terra','Terra',['#231904','#FCF5DD','#983A18','#E7BF92','#755339','#F1E8CC'],'Literata','Onest'),
  theme('prism','Prism',['#201734','#F1E9FD','#7737E4','#C6A7F1','#6E657F','#E4D9FB'],'Unbounded','Inter'),
  theme('studio','Studio',['#FFFEF8','#29312C','#B7F569','#49623F','#BEC9C1','#37453F'],'Jost','Jost'),
  theme('folios','Folio',['#242822','#FBF3DB','#C5452F','#F4D6B0','#646F53','#ECE9D1'],'Source Serif 4','Source Sans 3'),
  theme('relay','Relay',['#161628','#FE9F94','#3928C7','#FFCEC2','#6C2F33','#FDB6A9'],'IBM Plex Sans','IBM Plex Sans'),
  theme('cobalt','Cobalt',['#FEFEFC','#163BF4','#ECFD83','#112BBA','#BCCAFF','#254CFE'],'Inter Tight','Inter')
]
const localPalette=[
  ['ink','000000'],['paper','FFFFFF'],['blue','0D99FF'],['green','14AE5C'],
  ['pink','EA10AC'],['yellow','FFD755'],['subtle','BDE3FF'],['accent','B924FF']
]
const localType:Array<[string,string,number]>=[
  ['title','Title',96],['h1','Header',72],['h2','Subheader',48],['body','Body',36],['body3','Caption',24]
]
const local:DeckTheme={
  ...theme('local','Local slide colors'),
  styles:localType.map(([id,name,size])=>({id,name,size,family:'Inter',weight:400,line:120,autoLine:true,tracking:0,italic:false})),
  paints:localPalette.map(([id,value],index)=>({id,hex:'#'+value,name:'Color '+(index+1)}))
}
export function preset(id:string){return id==='local'?local:themes.find(t=>t.id===id)??legacyLight}
export function paintWith(theme:DeckTheme,id:string){return theme.paints.find(p=>p.id===id)??legacyLight.paints.find(p=>p.id===id)??theme.paints[0]}
/** Localize built-in labels without translating a custom name saved in the file. */
export function themeLabel(theme:DeckTheme,labels:MessagesOf<'slideTheme'>){
  const {id,name}=theme
  if((id==='white'||id==='black'||id==='light'||id==='dark'||id==='contrast')&&name===preset(id).name)return labels[id]
  return name
}
export function palette(theme:DeckTheme,id:string){return paintWith(theme,id).hex}
export function swatches(theme:DeckTheme){return ['paper','subtle','accent','ink'].map(key=>palette(theme,key))}
export function textWith(theme:DeckTheme,id:string){return theme.styles.find(p=>p.id===id)??theme.styles.find(p=>p.id===((id==='note')?'body3':'body'))??theme.styles[0]}
export function freeTheme(theme:DeckTheme,id=crypto.randomUUID() as string):DeckTheme{
  return {...theme,id,collection:undefined,library:undefined,revision:undefined,
    styles:theme.styles.map(value=>({...value,ref:undefined})),paints:theme.paints.map(value=>({...value,ref:undefined}))}
}
