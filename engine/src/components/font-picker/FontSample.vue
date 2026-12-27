<script setup lang="ts">
import {computed,ref,watch} from 'vue'
import {byFamily} from '@/app/editor/fonts/catalog'

const {family,text,personal=false}=defineProps<{family:string;text?:string;personal?:boolean}>()
const preview=ref('')
const hovered=ref(false)
const large=computed(()=>!!source.value&&source.value.size>4200000)
const source=computed(()=>{
  if(personal)return undefined
  const files=byFamily.value.get(family)?.files??[]
  const regular=files.find(f=>!f.italic&&(f.weight===400||f.weightAxis&&f.weightAxis[0]<=400&&f.weightAxis[1]>=400))
  return regular??files.find(f=>!f.italic)??files[0]
})
// Scroll through thousands of names without permanently registering every face
// with CanvasKit. Preview fonts live only as long as their visible picker rows.
watch([source,()=>family,hovered],([file,name,over],_,cleanup)=>{
  preview.value=''
  if(!file||file.size>4200000&&!over)return
  let active=true
  let face:FontFace|undefined
  const label='Stage Preview '+name
  const timer=setTimeout(()=>{
    face=new FontFace(label,'url('+file.path+')')
    void face.load().then(font=>{
      if(!active)return
      document.fonts.add(font)
      preview.value=label
    }).catch(()=>{})
  },file.size>3000000?320:75)
  cleanup(()=>{active=false;clearTimeout(timer);if(face)document.fonts.delete(face)})
},{immediate:true})
</script>
<template>
  <span dir="auto" class="block min-w-0 truncate" :style="{fontFamily:JSON.stringify(preview||family)+',Inter,sans-serif'}"
    @mouseenter="large&&(hovered=true)" @mouseleave="large&&(hovered=false)">{{text||family}}</span>
</template>
