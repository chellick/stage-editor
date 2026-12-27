import lucide from '@iconify-json/lucide/icons.json?url'
import tabler from '@iconify-json/tabler/icons.json?url'
import * as v from 'valibot'
import {createIconifyProvider,type IconCollection} from '@open-pencil/core/icons'

const sets=new Map([
  ['lucide',{url:lucide,name:'Lucide',license:'ISC'}],
  ['tabler',{url:tabler,name:'Tabler Icons',license:'MIT'}]
])
const props={width:v.optional(v.number()),height:v.optional(v.number()),rotate:v.optional(v.number()),
  hFlip:v.optional(v.boolean()),vFlip:v.optional(v.boolean()),hidden:v.optional(v.boolean())}
const schema=v.pipe(v.string(),v.parseJson(),v.object({prefix:v.string(),width:v.number(),height:v.number(),
  icons:v.record(v.string(),v.object({...props,body:v.string()})),
  aliases:v.optional(v.record(v.string(),v.object({...props,parent:v.string()}))) }))
type SetFile=v.InferOutput<typeof schema>
type Collection={set:SetFile;info:IconCollection;names:string[]}
const cached=new Map<string,Promise<Collection>>()

// The only fetches here address Vite assets compiled from the two pinned packages.
// Preserve the editable SVG path geometry, aliases, strokes and inherited color.
function load(prefix:string){
  const existing=cached.get(prefix)
  if(existing)return existing
  const spec=sets.get(prefix)
  const read=async():Promise<Collection>=>{
    if(!spec)throw Error('Missing local icon set')
    const result=await fetch(spec.url)
    const set=v.parse(schema,await result.text())
    if(set.prefix!==prefix)throw Error('Wrong icon set')
    const names=Object.keys(set.icons).filter(name=>!set.icons[name].hidden)
    const info={prefix,name:spec.name,license:spec.license,total:names.length,category:null,multicolor:false}
    return {set,names,info}
  }
  const task=read().catch((error:unknown)=>{cached.delete(prefix);throw error})
  cached.set(prefix,task)
  return task
}
const all=()=>Promise.all([...sets.keys()].map(load))
const translations:Record<string,string>={
  дом:'house home',ключ:'key',код:'code',круг:'circle',плюс:'plus',минус:'minus',солнц:'sun',лун:'moon',ноч:'moon',
  телефон:'phone smartphone',компьютер:'computer laptop',ноутбук:'laptop',камер:'camera',фото:'photo camera image',изображ:'image photo',
  облак:'cloud',серд:'heart',звезд:'star',видео:'video movie film',музык:'music volume',аудио:'audio headphones',звук:'volume',
  стрелк:'arrow',вверх:'up',вниз:'down',вправо:'right',влево:'left',график:'chart graph trending',диаграм:'chart',рост:'trending-up',
  анализ:'chart activity',аналит:'chart activity',статист:'chart graph',таблиц:'table',данны:'database',сервер:'server',
  работ:'briefcase',иде:'bulb lightbulb',ламп:'lamp lightbulb',футбол:'ball-football goal soccer',мяч:'ball',спорт:'ball trophy',
  трениров:'dumbbell',бег:'run running',игр:'gamepad device-gamepad',побед:'trophy medal award',кубок:'trophy',цель:'target goal',
  человек:'user person',люди:'users',команд:'users team',пользов:'user',профил:'user',групп:'group users',коммент:'message',
  облачно:'cloud',настрой:'settings',меню:'menu',поиск:'search',безопас:'shield lock',замок:'lock',галоч:'check',
  крест:'x cross',минут:'clock timer',час:'clock watch',время:'clock timer',таймер:'timer',дата:'calendar',календар:'calendar',
  карт:'map',земл:'earth globe world',мир:'globe world',точк:'point dot map-pin',путешест:'plane train',планет:'planet earth',
  ракет:'rocket',мозг:'brain',ии:'ai robot brain sparkles',нейр:'brain network',робот:'robot bot',памят:'memory',плат:'card',
  молни:'bolt zap',деньг:'cash money coin',банк:'bank building-bank',доллар:'dollar',монет:'coin',учеб:'school graduation',
  книг:'book',школ:'school',образован:'graduation school',студент:'graduation',универ:'school university',письм:'mail',почт:'mail',
  сообщ:'message chat',чат:'chat message',подар:'gift',корзин:'trash cart',мусор:'trash',чемод:'luggage briefcase',
  машин:'car',авто:'car',транспорт:'car bus truck',велосип:'bike bicycle',самолет:'plane',сет:'network',связ:'link network',
  загруз:'download upload',файл:'file',документ:'file',папк:'folder',текст:'text type',глаз:'eye',лист:'leaf file',цвет:'palette color',
  дерев:'tree',гор:'mountain',кофе:'coffee',микроф:'microphone mic',вопрос:'question help',ответ:'message',вниман:'alert warning',
  провер:'check',ошиб:'alert circle-x',инфо:'info',замет:'notebook',презентац:'presentation slideshow',слайд:'presentation slides',
  флаг:'flag',пин:'pin',марк:'marker highlighter',куб:'cube box',ручк:'pen',каранд:'pencil',огон:'flame fire',
  улыб:'smile mood-smile',награ:'award medal',билет:'ticket',сертифик:'certificate award',ссыл:'link',спис:'list',сло:'layers',
  ракета:'rocket',чатбот:'bot',пользователь:'user'
}
function terms(word:string){
  const match=Object.hasOwn(translations,word)?word:Object.keys(translations).find(key=>word.startsWith(key))
  return match?translations[match].split(' '):[word]
}
function grade(name:string,words:string[][]){
  let cost=0
  for(const choices of words){
    let best=9999
    for(const word of choices){
      const offset=name.indexOf(word)
      if(offset!==-1)best=Math.min(best,name===word?0:offset===0?1:name[offset-1]==='-'?2:3)
    }
    if(best===9999)return best
    cost+=best
  }
  return cost
}

export const offlineIcons=createIconifyProvider({
  async fetchCollection(prefix){
    if(!sets.has(prefix))return {prefix,icons:{}}
    return (await load(prefix)).set
  },
  async collectionIcons(prefix){
    return (await load(prefix)).names.map(name=>prefix+':'+name)
  },
  async collections(){
    return (await all()).map(c=>c.info)
  },
  async search(query,options){
    const words=query.trim().toLowerCase().replaceAll('ё','е').split(/[\s_]+/u).filter(Boolean).map(terms)
    const filter=options?.prefix
    const sources=filter?[await load(filter)]:await all()
    const rows:Array<{name:string;id:string;rank:number}>=[]
    const collections:Record<string,{name:string;total:number}>={}
    for(const {info,names} of sources){
      collections[info.prefix]={name:info.name,total:info.total}
      for(const name of names){
        const rank=grade(name,words)
        if(rank<9999)rows.push({name,id:info.prefix+':'+name,rank})
      }
    }
    rows.sort((a,b)=>a.rank-b.rank||a.name.length-b.name.length||a.name.localeCompare(b.name,'en'))
    return {icons:rows.slice(0,options?.limit??64).map(row=>row.id),total:rows.length,collections}
  }
})
export const examples=[
  'rocket','chart-no-axes-combined','users','lightbulb','brain','target','handshake','globe','presentation','trending-up','heart','star','circle-check','hourglass','calendar','message-circle','map-pin','book-open','graduation-cap','database','flask-conical','mic','video','camera','file-chart-column','circle-play','sparkles','cloud','eye','mail','dollar-sign','link','compass','monitor','pencil','sun','chart-pie','boxes','package','layers','flag','zap','microscope','mountain','trophy','git-branch','chart-line','leaf'
].map(n=>'lucide:'+n)
