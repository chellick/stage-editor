import {useLocalStorage} from '@vueuse/core'

const small=useLocalStorage('stage:nudge',1)
const big=useLocalStorage('stage:big-nudge',10)

export function nudgeAmount(large:boolean) {
 const value=large?big.value:small.value
 return Number.isFinite(value)&&value>=.01&&value<=10000?value:large?10:1
}
export function setNudge(large:boolean,raw:string){
  const value=Number(raw.replace(/\s*(?:px|пкс?)\s*$/i,'').replace(',','.'))
  if(Number.isFinite(value)&&value>=.01&&value<=10000){
    const target=large?big:small
    target.value=Math.round(value*1000)/1000
  }
  return nudgeAmount(large)
}
