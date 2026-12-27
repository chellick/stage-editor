<script setup lang="ts">
import { templateRef } from '@vueuse/core'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  MenubarContent,
  MenubarMenu,
  MenubarPortal,
  MenubarTrigger
} from 'reka-ui'
import { computed, watch } from 'vue'

import { formatShortcut } from '@open-pencil/vue/editor/commands'
import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { useSlideCommands } from '@/app/editor/slides/commands/model'
import { useAppMenu } from '@/app/shell/menu/app-menu'
import { useDocumentNameRename } from '@/app/shell/menu/document-name'
import { isMenuAction, visibleMenuEntries } from '@/app/shell/menu/entry'
import { stageHost } from '@/app/stage/host'
import { bindCanvasMenus } from '@/app/stage/menus'
import { stageAction } from '@/app/stage/session'
import { activeTab, allTabs, createHomeTab, switchTab } from '@/app/tabs'
import AppMenuItems from '@/components/shell/AppMenuItems.vue'
import { useChosenMenuAction } from '@/components/shell/useChosenMenuAction'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import AppMenubarRoot from '@/components/ui/menu/AppMenubarRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'

const { inline = false, compact = false } = defineProps<{ inline?: boolean; compact?: boolean }>()
const store = useEditorStore()
const menu = useMessages('menu')
const files = useMessages('files')
const slides = useMessages('slides')
const playback = useMessages('showTools')
const stage = useMessages('stage')
const data = useMessages('slideData')
const lib = useMessages('slideLibrary')
const settings = useMessages('settings')
const extras = useSlideCommands()
const check = useMessages('preflight')
const more = useMessages('slideCommands')
const gpt = useMessages('slideGPT')
const helper = useMessages('outline')
const guide = useMessages('guide')
const { topMenus } = useAppMenu()
const { choose, run } = useChosenMenuAction()
const ui = useMenuUI({
  content: 'min-w-[9.5625rem] max-h-[85vh] [&_[role=menuitem]]:h-[1.5625rem]',
  item: 'justify-start gap-2.5'
})
const documents = computed(() => allTabs.value.filter((t) => !t.isHome && !t.isNewFile))
const dirty = computed(() => documents.value.some((t) => t.isActive && t.isDirty))
const { rename, editingName, startRename, commitRename } = useDocumentNameRename(store)
const input = templateRef<HTMLInputElement>('input')
watch(input, (field) => {
  if (field) void rename.focusInput(field)
})

function item(label: string, command: string, shortcut?: string): MenuEntry {
  return { label, menuId: 'stage-' + command, action: () => void stageAction(command), shortcut }
}
const divider: MenuEntry = { separator: true }
const omit = new Set([
  'view-split-right',
  'view-split-down',
  'toggle-ui',
  'toggle-ai',
  'toggle-preview',
  'toggle-frame-play',
  'profiler',
  'previous-page',
  'next-page',
  'view.nextPage',
  'view.previousPage',
  'view.zoomPreviousFrame',
  'view.zoomNextFrame'
])
function subMenu(label: string, items: MenuEntry[]): MenuEntry[] {
  const m = menu.value,
    extra = extras?.value
  if (label === m.file)
    return [
      item(slides.value.newPresentation, 'new', formatShortcut('Mod+N')),
      item(m.open, 'open', formatShortcut('Mod+O')),
      item(helper.value.pdf, 'import-pdf'),
      item(helper.value.menu, 'outline'),
      item(stage.value.picture, 'image', formatShortcut('Mod+Shift+K')),
      divider,
      item(m.save, 'save', formatShortcut('Mod+S')),
      item(m.saveAs, 'save-as', formatShortcut('Mod+Shift+S')),
      item(check.value.title, 'preflight'),
      item(stage.value.exportCopy, 'share'),
      {
        label: more.value.export,
        sub: [
          item(stage.value.staticPdf, 'pdf'),
          item(stage.value.editablePptx, 'pptx'),
          item(stage.value.imageSequence, 'png'),
          item(stage.value.interactiveHtml, 'offline'),
          item(playback.value.movie, 'movie')
        ]
      },
      ...items.filter((i) => isMenuAction(i) && i.menuId === 'export-selection'),
      divider,
      item(m.saveToVersionHistory, 'version-new', formatShortcut('Mod+Alt+S')),
      item(m.showVersionHistory, 'versions'),
      divider,
      item(m.closeTab, 'close', formatShortcut('Mod+W'))
    ]
  if (!extra) return items
  if (label === m.view)
    return visibleMenuEntries([
      ...extra.view,
      divider,
      ...items.filter((e) => !isMenuAction(e) || !e.menuId || !omit.has(e.menuId))
    ])
  if (label === m.text) return extra.text
  if (label === m.edit) return visibleMenuEntries([...items, divider, ...extra.edit])
  if (label === m.object)
    return visibleMenuEntries([
      ...extra.object,
      divider,
      ...items.filter(
        (e) =>
          !isMenuAction(e) ||
          !['selection.goToMainComponent', 'selection.createSlot'].includes(e.menuId ?? '')
      )
    ])
  return items
}
const items = computed<MenuEntry[]>(() => [
  { label: files.value.home, action: () => createHomeTab() },
  item(stage.value.actions, 'actions', formatShortcut('Mod+K')),
  divider,
  ...topMenus.value
    .filter((g) => g.label !== menu.value.help)
    .map((group) => ({ label: group.label, sub: subMenu(group.label, group.items) })),
  { label: more.value.vector, sub: extras?.value.vector },
  {
    label: slides.value.slides,
    sub: [
      item(slides.value.newSlide, 'templates'),
      ...(stageHost ? [item(gpt.value.title, 'gpt')] : []),
      item(helper.value.heading, 'assistant'),
      item(stage.value.addBlank, 'add', formatShortcut('Shift+S')),
      divider,
      item(stage.value.picture, 'image'),
      item(data.value.addChart, 'chart'),
      item(data.value.addTable, 'table'),
      divider,
      item(slides.value.slideView, 'slide-view'),
      item(slides.value.gridView, 'grid-view'),
      item(slides.value.designMode, 'design', formatShortcut('Shift+D')),
      item(slides.value.notes, 'toggle-notes'),
      divider,
      item(slides.value.present, 'present', formatShortcut('Mod+Alt+Enter')),
      item(slides.value.presentFromStart, 'present-all', formatShortcut('Mod+Shift+Enter')),
      item(slides.value.presentWithNotes, 'notes', formatShortcut('Mod+Alt+Shift+Enter')),
      item(playback.value.rehearse, 'rehearse')
    ]
  },
  {
    label: stage.value.plugins,
    sub: [
      item(more.value.manage, 'plugins'),
      item(more.value.replay, 'rerun', formatShortcut('Mod+Alt+P'))
    ]
  },
  divider,
  { label: more.value.preferences, menuId: 'slides-preferences', sub: extras?.value.preferences },
  item(settings.value.title, 'settings'),
  item(stage.value.fonts, 'fonts'),
  {
    label: lib.value.title,
    sub: [
      item(lib.value.components, 'assets', formatShortcut('Shift+I')),
      item(lib.value.edit, 'libraries'),
      item(lib.value.publish, 'library-publish'),
      divider,
      item(lib.value.styles, 'style-library')
    ]
  },
  {
    label: menu.value.help,
    sub: [
      ...(stageHost ? [item(guide.value.heading, 'guide')] : []),
      item(menu.value.keyboardShortcuts, 'shortcuts'),
      item(more.value.openSample, 'example')
    ]
  }
])
bindCanvasMenus(items)
</script>

<template>
  <div
    class="flex min-w-0 shrink-0"
    :class="inline ? 'items-center gap-1 p-2' : 'flex-col border-b border-border pb-2'"
  >
    <div class="flex shrink-0 items-center justify-between" :class="{ 'px-2 pt-2': !inline }">
      <AppMenubarRoot>
        <MenubarMenu>
          <MenubarTrigger
            class="flex h-8 w-11 shrink-0 items-center justify-center gap-0.5 rounded-md hover:bg-hover data-[state=open]:bg-hover"
            data-test-id="deck-file"
            :aria-label="menu.file"
          >
            <icon-lucide-gallery-horizontal-end class="size-4.5 text-surface" />
            <icon-lucide-chevron-down class="size-3 text-surface" />
          </MenubarTrigger>
          <MenubarPortal>
            <MenubarContent
              :side-offset="4"
              align="start"
              :class="ui.content"
              @close-auto-focus="run"
            >
              <MenuScrollArea><AppMenuItems :items="items" @choose="choose" /></MenuScrollArea>
            </MenubarContent>
          </MenubarPortal>
        </MenubarMenu>
      </AppMenubarRoot>
      <IconButton
        v-if="!compact"
        :label="helper.heading"
        data-test-id="deck-assistant"
        class="size-7 shrink-0 rounded-md text-surface"
        :class="{ 'ms-1': !inline }"
        @click="stageAction('assistant')"
      >
        <icon-lucide-sparkles class="size-4" />
      </IconButton>
      <IconButton
        v-if="stageHost && !inline"
        data-test-id="deck-gpt"
        :label="gpt.title"
        class="me-auto size-7 shrink-0 rounded-md text-surface"
        @click="stageAction('gpt')"
      >
        <icon-lucide-message-circle class="size-4" />
      </IconButton>
      <slot v-if="!inline" />
    </div>
    <div
      v-if="!compact"
      class="flex min-w-0 items-center"
      :class="inline ? 'max-w-58' : 'mx-3 mt-1 h-5'"
    >
      <input
        v-if="editingName"
        ref="input"
        class="h-6 min-w-0 flex-1 rounded bg-input px-1 text-[0.8125rem] font-semibold text-surface"
        data-test-id="app-document-name-input"
        :value="store.state.documentName"
        @blur="commitRename($event)"
        @keydown="rename.onKeydown"
      />
      <button
        v-else
        type="button"
        class="min-w-0 truncate rounded px-1 py-0.5 text-start text-[0.8125rem] font-semibold hover:bg-hover"
        data-test-id="app-document-name"
        @click="startRename"
      >
        {{ store.state.documentName }}
      </button>
      <AppDropdownMenuRoot>
        <DropdownMenuTrigger as-child>
          <IconButton :label="stage.editFile" class="size-5 shrink-0" data-test-id="deck-file-menu">
            <icon-lucide-chevron-down class="size-3" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent
            align="start"
            :side-offset="5"
            :class="[ui.content, 'overflow-y-auto']"
          >
            <DropdownMenuItem :class="ui.item" @select="startRename"
              ><icon-lucide-pencil class="size-3.5" />{{ stage.rename }}</DropdownMenuItem
            >
            <DropdownMenuItem
              :class="ui.item"
              data-test-id="deck-save"
              @select="stageAction('save')"
              ><icon-lucide-save class="size-3.5" />{{ menu.save }}</DropdownMenuItem
            >
            <DropdownMenuItem :class="ui.item" @select="stageAction('save-as')"
              ><icon-lucide-copy class="size-3.5" />{{ stage.localCopy }}</DropdownMenuItem
            >
            <DropdownMenuItem :class="ui.item" @select="stageAction('preflight')"
              ><icon-lucide-list-checks class="size-3.5" />{{ check.title }}</DropdownMenuItem
            >
            <DropdownMenuItem :class="ui.item" @select="stageAction('share')"
              ><icon-lucide-file-down class="size-3.5" />{{ stage.exportCopy }}</DropdownMenuItem
            >
            <DropdownMenuItem
              :class="ui.item"
              data-test-id="version-menu"
              @select="stageAction('versions')"
              ><icon-lucide-history class="size-3.5" />{{
                menu.showVersionHistory
              }}</DropdownMenuItem
            >
            <DropdownMenuSeparator :class="ui.separator" />
            <DropdownMenuItem
              v-for="tab in documents"
              :key="tab.id"
              :class="ui.item"
              @select="switchTab(tab.id)"
            >
              <icon-lucide-check
                v-if="tab.id === activeTab?.id"
                class="size-3.5"
              /><icon-lucide-file v-else class="size-3.5" />
              <span class="max-w-56 truncate">{{ tab.name }}</span>
              <span v-if="tab.isDirty" class="size-1.5 rounded-full bg-accent" />
            </DropdownMenuItem>
            <DropdownMenuItem :class="ui.item" @select="stageAction('close')"
              ><icon-lucide-x class="size-3.5" />{{ menu.closeTab }}</DropdownMenuItem
            >
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </AppDropdownMenuRoot>
      <span v-if="dirty" class="mx-1 size-1.5 shrink-0 rounded-full bg-muted" />
    </div>
    <slot v-if="inline" />
  </div>
</template>
