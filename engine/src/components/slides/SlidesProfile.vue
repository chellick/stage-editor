<script setup lang="ts">
import { DropdownMenuContent,DropdownMenuItem,DropdownMenuPortal,DropdownMenuTrigger,DropdownMenuSeparator } from 'reka-ui'
import { useLocale, useMessages } from '@open-pencil/vue/i18n'

import { useAppTheme } from '@/app/shell/theme'
import {openSettingsDialog} from '@/app/settings/dialog'
import {stageHost} from '@/app/stage/host'
import {stageAction} from '@/app/stage/session'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import {useMenuUI} from '@/components/ui/menu/menu'

const stage=useMessages('stage')
const menu=useMessages('menu')
const settings=useMessages('settings')
const {theme,setTheme}=useAppTheme()
const modes=['light','dark','auto'] as const
const {locale,setLocale}=useLocale()
const ui=useMenuUI({content:'min-w-50',item:'justify-start gap-2'})
</script>

<template>
  <AppDropdownMenuRoot>
    <DropdownMenuTrigger class="flex h-8 items-center gap-1 rounded-md px-1 hover:bg-hover data-[state=open]:bg-hover" :aria-label="stage.profile" data-test-id="deck-profile">
      <span class="inline-flex size-6 items-center justify-center rounded-full bg-[#1bb493] text-2xs font-medium text-white">S</span>
      <icon-lucide-chevron-down class="size-3"/>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent align="start" :class="ui.content" :side-offset="4">
        <DropdownMenuItem :class="ui.item" @select="stageAction('settings')"><icon-lucide-settings-2 class="size-4"/>{{settings.title}}</DropdownMenuItem>
        <DropdownMenuItem v-if="stageHost" :class="ui.item" data-test-id="profile-dock" @select="openSettingsDialog('general')"><icon-lucide-app-window class="size-4"/>{{stage.dockTitle}}</DropdownMenuItem>
        <DropdownMenuItem v-if="stageHost" :class="ui.item" data-test-id="profile-mcp" @select="openSettingsDialog('mcp')"><icon-lucide-plug class="size-4"/>{{stage.stageBridge}}</DropdownMenuItem>
        <DropdownMenuItem :class="ui.item" @select="stageAction('fonts')"><icon-lucide-type class="size-4"/>{{stage.fonts}}</DropdownMenuItem>
        <DropdownMenuItem :class="ui.item" @select="stageAction('plugins')"><icon-lucide-blocks class="size-4"/>{{stage.plugins}}</DropdownMenuItem>
        <DropdownMenuSeparator :class="ui.separator"/>
        <DropdownMenuItem :class="ui.item" @select="setLocale(locale==='ru'?'en':'ru')"><icon-lucide-languages class="size-4"/>{{locale==='ru'?'English':'Русский'}}</DropdownMenuItem>
        <DropdownMenuSeparator :class="ui.separator"/>
        <div class="px-2 pt-1.5 pb-1 text-2xs text-muted">{{menu.theme}}</div>
        <DropdownMenuItem v-for="mode in modes" :key="mode" :class="ui.item" :data-test-id="'theme-'+mode" @select="setTheme(mode)">
          <icon-lucide-sun v-if="mode==='light'" class="size-4"/>
          <icon-lucide-moon v-else-if="mode==='dark'" class="size-4"/>
          <icon-lucide-monitor v-else class="size-4"/>
          {{mode==='light'?menu.themeLight:mode==='dark'?menu.themeDark:menu.themeAuto}}
          <icon-lucide-check v-if="theme===mode" class="ms-auto size-3.5"/>
        </DropdownMenuItem>
        <DropdownMenuSeparator :class="ui.separator"/>
        <DropdownMenuItem :class="ui.item" @select="stageAction('shortcuts')"><icon-lucide-keyboard class="size-4"/>{{menu.keyboardShortcuts}}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
</template>
