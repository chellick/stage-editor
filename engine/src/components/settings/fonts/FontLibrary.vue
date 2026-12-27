<script setup lang="ts">
import {useFileDialog,useVirtualList} from '@vueuse/core'
import {computed,nextTick,onMounted,ref,watch} from 'vue'
import {useMessages} from '@open-pencil/vue/i18n'
import {installedFontsChanged,loadFont} from '@/app/editor/fonts'
import {personalFonts,importFont,forgetFont,userFonts,type UserFont} from '@/app/editor/fonts/personal'
import {offlinePack,toggleFavorite,favorites} from '@/app/editor/fonts/catalog'
import FontSample from '@/components/font-picker/FontSample.vue'
import {toast} from '@/app/shell/ui'
import {stageError} from '@/app/stage/session'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
const t=useMessages('typeLibrary')
const common=useMessages('common')
const importing=ref(false)
const show=ref(false)
const search=ref('')
const sample=ref('')
const supports=ref(false)
const starred=ref(false)
const dialog=useFileDialog({accept:'.ttf,.otf,.ttc,.otc,.woff2',multiple:true,reset:true})
const families=computed(()=>offlinePack.value.filter(item=>(!starred.value||favorites.value.has(item.family))&&(!supports.value||item.cyrillic)&&item.family.toLowerCase().includes(search.value.trim().toLowerCase())))
const alphabet=computed(()=>offlinePack.value.filter(f=>f.cyrillic).length)
const { list,containerProps,wrapperProps }=useVirtualList(families,{itemHeight:68,overscan:3})
watch([families,show],()=>{void nextTick(()=>{if(containerProps.ref.value)containerProps.ref.value.scrollTop=0})})
const css=(name:string)=>({fontFamily:JSON.stringify(name)+', Inter, sans-serif'})
function describe(item:UserFont){return [...new Set(item.faces.map(f=>f.family))].join(', ')}
onMounted(()=>{void personalFonts().catch(stageError)})

watch(userFonts,items=>{
  for(const item of items.slice(0,20))for(const face of item.faces.slice(0,1))void loadFont(face.family,face.style).catch(()=>undefined)
},{immediate:true})
async function load(files:FileList|null){
  if(importing.value||!files?.length)return
  importing.value=true
  try{
    for(const file of Array.from(files)){
      try{await importFont(file)}catch(error){stageError(error)}
    }
    installedFontsChanged()
  } finally {importing.value=false}
}
dialog.onChange(load)
async function remove(item:UserFont){
  try{await forgetFont(item.id);installedFontsChanged();toast.info(t.value.removed)}catch(error){stageError(error)}
}
</script>
<template>
  <SettingsSection>
    <template #title>{{t.title}}</template>
    <SettingsGroup>
      <SettingsRow :label="t.personal" :hint="t.hint" @dragover.prevent @drop.prevent.stop="load($event.dataTransfer?.files??null)">
        <AppButton variant="outline" data-test-id="font-add" :loading="importing" @click="dialog.open()">
          <icon-lucide-plus class="size-3.5"/>{{t.add}}
        </AppButton>
      </SettingsRow>
      <SettingsRow v-for="font in userFonts" :key="font.id" :description="font.name" :data-font-file="font.name">
        <template #label><span class="text-base" :style="css(font.faces[0].family)">{{describe(font)}}</span></template>
        <IconButton :label="t.remove" class="size-7" data-test-id="font-forget" @click="remove(font)"><icon-lucide-trash-2 class="size-3.5"/></IconButton>
      </SettingsRow>
      <SettingsRow :label="t.pack" :description="offlinePack.length+' '+t.families+' · '+t.cyrillic+' '+alphabet">
        <AppButton variant="outline" data-test-id="fonts-browse" @click="show=!show">{{show?t.hide:t.browse}}</AppButton>
      </SettingsRow>
      <div v-if="show" class="flex flex-col gap-2 px-4 pb-4">
        <div class="flex items-center gap-3 text-xs">
          <input v-model="search" data-test-id="fonts-search" :aria-label="common.search" :placeholder="common.search" class="h-7 min-w-0 flex-1 rounded bg-hover px-2"/>
          <IconButton data-test-id="fonts-starred" :label="t.favorites" class="size-6" :class="{'text-[#ff5c16]':starred}" @click="starred=!starred"><icon-lucide-star class="size-3.5" :class="{'fill-current':starred}"/></IconButton>
          <label class="flex items-center gap-1"><input v-model="supports" data-test-id="fonts-cyrillic" type="checkbox" class="accent-[#ff5c16]"/>{{t.cyrillic}}</label>
        </div>
        <input v-model="sample" :aria-label="t.preview" :placeholder="t.sample" maxlength="160" class="h-7 rounded bg-hover px-2 text-xs"/>
        <div v-bind="containerProps" data-test-id="font-library" class="max-h-60 overscroll-contain" :data-count="families.length">
          <div v-bind="wrapperProps">
            <div v-for="{data:font} in list" :key="font.family" :data-family="font.family" class="h-[68px] border-b border-border py-2">
              <div class="flex h-5 items-center justify-between gap-1 text-2xs text-muted">
                <span class="min-w-0 flex-1 truncate">{{font.family}}</span>
                <span v-if="font.cyrillic">{{t.cyrillic}}</span>
                <IconButton :label="favorites.has(font.family)?t.removeFavorite:t.addFavorite" class="size-5"
                  data-test-id="font-favorite" @click="toggleFavorite(font.family)">
                  <icon-lucide-star class="size-3.5" :class="{'fill-current text-[#ff5c16]':favorites.has(font.family)}"/>
                </IconButton>
              </div>
              <FontSample class="mt-1 text-xl" :family="font.family" :text="sample||(font.cyrillic?t.sample:'Sphinx of black quartz, judge my vow')"/>
            </div>
          </div>
          <div v-if="!families.length" class="p-3 text-center text-xs text-muted">{{t.noMatch}}</div>
        </div>
      </div>
    </SettingsGroup>
  </SettingsSection>
</template>
