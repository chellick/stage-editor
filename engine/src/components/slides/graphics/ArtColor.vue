<script setup lang="ts">
const value=defineModel<string>({required:true})
const {label,code}=defineProps<{label:string;code:string}>()
function change(event:Event){
 const input=event.target
 if(!(input instanceof HTMLInputElement))return
 const text=input.value.trim().replace(/^#/,'').toUpperCase()
 if(/^[A-F0-9]{6}$/.test(text))value.value='#'+text
 input.value=value.value.slice(1)
}
</script>
<template>
  <div class="flex flex-col gap-1">
    <span class="truncate text-2xs text-muted">{{label}}</span>
    <div class="flex h-7 min-w-0 items-center gap-1.5 rounded-md bg-hover px-1.5 focus-within:ring-1 focus-within:ring-accent">
      <label class="relative block size-4 shrink-0 cursor-pointer rounded border border-black/10" :style="{background:value}">
        <input v-model="value" class="absolute inset-0 h-full w-full cursor-pointer opacity-0" type="color" :aria-label="label"/>
      </label>
      <input :value="value.slice(1).toUpperCase()" maxlength="7" :aria-label="label" :data-test-id="'art-'+code" class="h-full min-w-0 flex-1 text-2xs tabular-nums outline-none" @change="change" @keydown.enter.stop.prevent="change"/>
    </div>
  </div>
</template>
