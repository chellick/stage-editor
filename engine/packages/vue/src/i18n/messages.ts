import type { Messages, TranslationsJSON } from '@nanostores/i18n'
import { mapValues } from 'es-toolkit'

import { i18n } from '#vue/i18n/create'
import { aiMessageDefaults } from '#vue/i18n/messages/ai'
import { planMessageDefaults } from '#vue/i18n/messages/ai/plan'
import { suggestionMessageDefaults } from '#vue/i18n/messages/ai/suggestions'
import { automationMessageDefaults } from '#vue/i18n/messages/automation'
import { cloudMessageDefaults } from '#vue/i18n/messages/cloud/editor'
import { cloudEmbedMessageDefaults } from '#vue/i18n/messages/cloud/embed'
import { cloudPortalMessageDefaults } from '#vue/i18n/messages/cloud/portal'
import { appPortalMessageDefaults } from '#vue/i18n/messages/cloud/portal/apps'
import { communityPortalMessageDefaults } from '#vue/i18n/messages/cloud/portal/community'
import { personPortalMessageDefaults } from '#vue/i18n/messages/cloud/portal/person'
import { planPortalMessageDefaults } from '#vue/i18n/messages/cloud/portal/plan'
import { requestPortalMessageDefaults } from '#vue/i18n/messages/cloud/portal/requests'
import { accessTokenPortalMessageDefaults } from '#vue/i18n/messages/cloud/portal/tokens'
import { cloudWidgetMessageDefaults } from '#vue/i18n/messages/cloud/widget'
import { codeMessageDefaults } from '#vue/i18n/messages/code'
import { collaborationMessageDefaults } from '#vue/i18n/messages/collaboration'
import { commandMessageDefaults } from '#vue/i18n/messages/commands'
import { commentMessageDefaults } from '#vue/i18n/messages/comments'
import { commonMessageDefaults } from '#vue/i18n/messages/common'
import { credentialsMessageDefaults } from '#vue/i18n/messages/credentials'
import { designCheckMessageDefaults } from '#vue/i18n/messages/design-check'
import { diagnosticsMessageDefaults } from '#vue/i18n/messages/diagnostics'
import { editorMessageDefaults } from '#vue/i18n/messages/editor'
import { figJamMessageDefaults } from '#vue/i18n/messages/figjam'
import { filesMessageDefaults } from '#vue/i18n/messages/files'
import { findMessageDefaults } from '#vue/i18n/messages/find'
import { fontsMessageDefaults } from '#vue/i18n/messages/fonts'
import { mediaMessageDefaults } from '#vue/i18n/messages/media'
import { menuMessageDefaults } from '#vue/i18n/messages/menu'
import { pageMessageDefaults } from '#vue/i18n/messages/pages'
import { panelMessageDefaults } from '#vue/i18n/messages/panels'
import { behaviourPanelMessageDefaults } from '#vue/i18n/messages/panels/behaviours'
import { libraryPanelMessageDefaults } from '#vue/i18n/messages/panels/libraries'
import { libraryBrowserMessageDefaults } from '#vue/i18n/messages/panels/libraries/browser'
import { motionPanelMessageDefaults } from '#vue/i18n/messages/panels/motion'
import { pickerPanelMessageDefaults } from '#vue/i18n/messages/panels/pickers'
import { typographyPanelMessageDefaults } from '#vue/i18n/messages/panels/typography'
import { permissionMessageDefaults } from '#vue/i18n/messages/permission'
import { recoveryMessageDefaults } from '#vue/i18n/messages/recovery'
import { renameMessageDefaults } from '#vue/i18n/messages/rename'
import { settingsMessageDefaults } from '#vue/i18n/messages/settings'
import { shapeMessageDefaults } from '#vue/i18n/messages/shapes'
import { stageMessageDefaults } from '#vue/i18n/messages/stage'
import { liveMessageDefaults } from '#vue/i18n/messages/live'
import { pluginsMessageDefaults } from '#vue/i18n/messages/plugins'
import { typeLibraryMessageDefaults } from '#vue/i18n/messages/typeLibrary'
import { audienceMessageDefaults } from '#vue/i18n/messages/audience'
import { galleryMessageDefaults } from '#vue/i18n/messages/gallery'
import { slideThemeMessageDefaults } from '#vue/i18n/messages/slideTheme'
import { slideDataMessageDefaults } from '#vue/i18n/messages/slideData'
import { showToolsMessageDefaults } from '#vue/i18n/messages/showTools'
import { slideLayerMessageDefaults } from '#vue/i18n/messages/slideLayer'
import { versionsMessageDefaults } from '#vue/i18n/messages/versions'
import { lanEditingMessageDefaults } from '#vue/i18n/messages/lanEditing'
import { deskMessageDefaults } from '#vue/i18n/messages/desk'
import { slideCommandsMessageDefaults } from '#vue/i18n/messages/slideCommands'
import { outlineMessageDefaults } from '#vue/i18n/messages/outline'
import { embeddedMessageDefaults } from '#vue/i18n/messages/embedded'
import { slideLibraryMessageDefaults } from '#vue/i18n/messages/slideLibrary'
import { preflightMessageDefaults } from '#vue/i18n/messages/preflight'
import { speakerToolsMessageDefaults } from '#vue/i18n/messages/speakerTools'
import { engagementMessageDefaults } from '#vue/i18n/messages/engagement'
import { slidePopupsMessageDefaults } from '#vue/i18n/messages/slidePopups'
import { photoToolsMessageDefaults } from '#vue/i18n/messages/photoTools'
import { guideMessageDefaults } from '#vue/i18n/messages/guide'
import { graphicsMessageDefaults } from '#vue/i18n/messages/graphics'
import { replaceFontsMessageDefaults } from '#vue/i18n/messages/replaceFonts'
import { vectorOpsMessageDefaults } from '#vue/i18n/messages/vectorOps'
import { spellingMessageDefaults } from '#vue/i18n/messages/spelling'
import { slideRangeMessageDefaults } from '#vue/i18n/messages/slideRange'
import { slideGPTMessageDefaults } from '#vue/i18n/messages/slideGPT'
import { codexModelMessageDefaults } from '#vue/i18n/messages/codexModel'
import { slideMessageDefaults } from '#vue/i18n/messages/slides'
import { statusMessageDefaults } from '#vue/i18n/messages/statuses'
import { storageMessageDefaults } from '#vue/i18n/messages/storage'
import { toolMessageDefaults } from '#vue/i18n/messages/tools'
import { updatesMessageDefaults } from '#vue/i18n/messages/updates'
import { variableEasingMessageDefaults } from '#vue/i18n/messages/variables/easing'
import { variablesMessageDefaults } from '#vue/i18n/messages/variables/panel'
import { variableTypeMessageDefaults } from '#vue/i18n/messages/variables/types'

/**
 * Every namespace's English messages, named by the path of its file under `messages/`, which is
 * also where each locale keeps its translations (`locales/<locale>/<namespace>.json`).
 */
export const messageDefaults = {
  ai: aiMessageDefaults,
  'ai/plan': planMessageDefaults,
  'ai/suggestions': suggestionMessageDefaults,
  automation: automationMessageDefaults,
  'cloud/editor': cloudMessageDefaults,
  'cloud/embed': cloudEmbedMessageDefaults,
  'cloud/portal': cloudPortalMessageDefaults,
  'cloud/portal/apps': appPortalMessageDefaults,
  'cloud/portal/community': communityPortalMessageDefaults,
  'cloud/portal/person': personPortalMessageDefaults,
  'cloud/portal/plan': planPortalMessageDefaults,
  'cloud/portal/requests': requestPortalMessageDefaults,
  'cloud/portal/tokens': accessTokenPortalMessageDefaults,
  'cloud/widget': cloudWidgetMessageDefaults,
  code: codeMessageDefaults,
  collaboration: collaborationMessageDefaults,
  commands: commandMessageDefaults,
  comments: commentMessageDefaults,
  common: commonMessageDefaults,
  credentials: credentialsMessageDefaults,
  'design-check': designCheckMessageDefaults,
  diagnostics: diagnosticsMessageDefaults,
  editor: editorMessageDefaults,
  figjam: figJamMessageDefaults,
  files: filesMessageDefaults,
  find: findMessageDefaults,
  fonts: fontsMessageDefaults,
  media: mediaMessageDefaults,
  menu: menuMessageDefaults,
  pages: pageMessageDefaults,
  panels: panelMessageDefaults,
  'panels/behaviours': behaviourPanelMessageDefaults,
  'panels/motion': motionPanelMessageDefaults,
  'panels/libraries': libraryPanelMessageDefaults,
  'panels/libraries/browser': libraryBrowserMessageDefaults,
  'panels/pickers': pickerPanelMessageDefaults,
  'panels/typography': typographyPanelMessageDefaults,
  permission: permissionMessageDefaults,
  recovery: recoveryMessageDefaults,
  rename: renameMessageDefaults,
  settings: settingsMessageDefaults,
  shapes: shapeMessageDefaults,
  stage: stageMessageDefaults,
  live: liveMessageDefaults,
  plugins: pluginsMessageDefaults,
  typeLibrary: typeLibraryMessageDefaults,
  audience: audienceMessageDefaults,
  gallery: galleryMessageDefaults,
  slideTheme: slideThemeMessageDefaults,
  slideData: slideDataMessageDefaults,
  showTools: showToolsMessageDefaults,
  slideLayer: slideLayerMessageDefaults,
  versions: versionsMessageDefaults,
  lanEditing: lanEditingMessageDefaults,
  desk: deskMessageDefaults,
  slideCommands: slideCommandsMessageDefaults,
  outline: outlineMessageDefaults,
  embedded: embeddedMessageDefaults,
  slideLibrary: slideLibraryMessageDefaults,
  preflight: preflightMessageDefaults,
  speakerTools: speakerToolsMessageDefaults,
  engagement: engagementMessageDefaults,
  slidePopups: slidePopupsMessageDefaults,
  photoTools: photoToolsMessageDefaults,
  guide: guideMessageDefaults,
  graphics: graphicsMessageDefaults,
  replaceFonts: replaceFontsMessageDefaults,
  vectorOps: vectorOpsMessageDefaults,
  spelling: spellingMessageDefaults,
  slideRange: slideRangeMessageDefaults,
  slideGPT: slideGPTMessageDefaults,
  codexModel: codexModelMessageDefaults,
  slides: slideMessageDefaults,
  statuses: statusMessageDefaults,
  storage: storageMessageDefaults,
  tools: toolMessageDefaults,
  updates: updatesMessageDefaults,
  'variables/easing': variableEasingMessageDefaults,
  'variables/panel': variablesMessageDefaults,
  'variables/types': variableTypeMessageDefaults
} as const

export type MessageNamespace = keyof typeof messageDefaults

/** A locale's translations: a file for every namespace, each with some of its messages. */
export type LocaleTranslations = Record<MessageNamespace, TranslationsJSON>

type MessageStores = {
  readonly [Namespace in MessageNamespace]: Messages<(typeof messageDefaults)[Namespace]>
}

/** Each namespace's messages in the current locale, as a store. */
export const messageStores = mapValues(messageDefaults, (defaults, namespace) =>
  i18n(namespace, defaults)
) as MessageStores
